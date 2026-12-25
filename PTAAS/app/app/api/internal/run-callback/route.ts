import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { coverage, findings, runs } from '@/db/schema';
import { apiError } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { claimNonce, markNonceStatus, readSignedBody } from '@/lib/hmac';
import { LIMITS } from '@/lib/limits';
import { validationErrorResponse } from '@/lib/validate';

const findingInputSchema = z.object({
  severity: z.enum(['critical', 'high', 'medium', 'low', 'info']),
  cwe: z.array(z.string().max(64)).default([]),
  cve: z.array(z.string().max(64)).default([]),
  endpoint: z.string().max(2048).default(''),
  confidence: z.enum(['proved', 'version', 'info']),
  title: z.string().min(1).max(500),
  evidencePath: z.string().min(1).max(1024),
  /** Texto de remediação do motor (o ecrã de detalhe mostra-o). */
  remediation: z.string().max(4000).optional(),
  /** Request/response, cvss, reachability — vai para o jsonb `detail`. */
  detail: z.record(z.string(), z.unknown()).optional(),
});

const coverageInputSchema = z.object({
  tested: z.number().int().min(0).default(0),
  skipped: z.number().int().min(0).default(0),
  note: z.string().max(1000).nullable().optional(),
});

const runCallbackSchema = z.object({
  runId: z.string().uuid(),
  orgId: z.string().uuid(),
  stage: z.string().trim().min(1).max(32),
  state: z.enum(['pending', 'running', 'done', 'error']).optional(),
  /** true só no último callback do run; sem isto, infere-se por estágio. */
  final: z.boolean().optional(),
  counters: z.record(z.string(), z.number().finite()).optional(),
  findings: z.array(findingInputSchema).default([]),
  coverage: coverageInputSchema.optional(),
  /** Sequência do callback dentro do run (entra no nonce do worker). */
  seq: z.number().int().min(0).optional(),
  engineExitCode: z.number().int().optional(),
  scopeSha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/)
    .optional(),
  evidenceCount: z.number().int().min(0).optional(),
  phases: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(32),
        status: z.enum(['ok', 'degraded', 'failed']),
      }),
    )
    .optional(),
});

type CallbackData = z.infer<typeof runCallbackSchema>;

function isFinalCallback(data: CallbackData): boolean {
  return data.final ?? (data.state === 'error' || data.stage === 'e5' || data.stage === 'worker');
}

/** Lançado dentro da transação para a desfazer: nenhum efeito (nem o nonce) persiste. */
class CallbackAbort extends Error {
  readonly outcome: 'not_found' | 'state_conflict' | 'evidence_incomplete';
  constructor(outcome: CallbackAbort['outcome']) {
    super(outcome);
    this.outcome = outcome;
  }
}

/** Ordinal da fase: e0→0, e1→1, e2→2, e3→3, e3e→4, e4→5, e5→6; 'worker' vai para o fim. */
function phaseOrdinal(stage: string): number {
  const order: Record<string, number> = {
    e0: 0,
    e1: 1,
    e2: 2,
    e3: 3,
    e3e: 4,
    e4: 5,
    e5: 6,
  };
  if (stage in order) return order[stage]!;
  const m = /^e(\d)$/.exec(stage);
  return m ? Number(m[1]) : 50;
}

function normalizeCallbackAliases(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return raw;
  }
  const obj = raw as Record<string, unknown>;
  const normalized: Record<string, unknown> = { ...obj };
  if (normalized.runId === undefined && obj.run_id !== undefined) {
    normalized.runId = obj.run_id;
  }
  if (normalized.orgId === undefined && obj.org_id !== undefined) {
    normalized.orgId = obj.org_id;
  }
  if (Array.isArray(obj.findings)) {
    normalized.findings = obj.findings.map((item) => {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) {
        return item;
      }
      const f = item as Record<string, unknown>;
      if (f.evidencePath === undefined && f.evidence_path !== undefined) {
        return { ...f, evidencePath: f.evidence_path };
      }
      return f;
    });
  }
  return normalized;
}

export async function POST(request: Request) {
  const signed = await readSignedBody(request, LIMITS.callback);
  if (!signed.ok) return signed.response;
  const { rawBody, nonce } = signed;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return validationErrorResponse([{ field: 'body', message: 'Invalid JSON body' }], 400);
  }

  const validated = runCallbackSchema.safeParse(normalizeCallbackAliases(parsedJson));
  if (!validated.success) {
    const issues = validated.error.issues.map((issue) => ({
      field: issue.path.length > 0 ? issue.path.map(String).join('.') : 'body',
      message: issue.message,
    }));
    return validationErrorResponse(issues, 400);
  }

  const data = validated.data;

  if (
    isFinalCallback(data) &&
    (data.state ?? 'done') !== 'error' &&
    (data.engineExitCode === undefined ||
      data.scopeSha256 === undefined ||
      data.evidenceCount === undefined)
  ) {
    return validationErrorResponse(
      [
        {
          field: 'body',
          message: 'engineExitCode, scopeSha256 and evidenceCount are required on a final callback',
        },
      ],
      400,
    );
  }

  let outcome: { status: 'idempotent' | 'updated' | 'nonce_conflict' };
  try {
    outcome = await runCallbackTx(data, nonce, rawBody);
  } catch (err) {
    if (err instanceof CallbackAbort) {
      if (err.outcome === 'not_found') return apiError('not_found', 'Run not found', 404);
      if (err.outcome === 'state_conflict') {
        return apiError('conflict', 'Run already finished as done; final error rejected', 409);
      }
      return apiError(
        'conflict',
        'Fewer evidence rows than evidenceCount; persist evidence and retry',
        409,
        { code: 'evidence_incomplete' },
      );
    }
    throw err;
  }

  if (outcome.status === 'nonce_conflict') {
    return apiError('conflict', 'Nonce already used with a different body', 409, {
      code: 'nonce_conflict',
    });
  }

  return NextResponse.json(
    {
      ok: true,
      idempotent: outcome.status === 'idempotent',
      runId: data.runId,
      stage: data.stage,
    },
    { status: 200 },
  );
}

async function runCallbackTx(
  data: CallbackData,
  nonce: string,
  rawBody: string,
): Promise<{ status: 'idempotent' | 'updated' | 'nonce_conflict' }> {
  return withTenant(data.orgId, async (tx) => {
    const claim = await claimNonce(tx, nonce, 'run-callback', rawBody);
    if (claim === 'idempotent') return { status: 'idempotent' as const };
    if (claim === 'conflict') return { status: 'nonce_conflict' as const };

    const runRes = await tx.execute(sql`
      SELECT id, state, counters, finished_at, mode, scope_sha256
      FROM runs
      WHERE id = ${data.runId}::uuid
        AND org_id = ${data.orgId}::uuid
      FOR UPDATE
    `);

    const runRow = runRes.rows[0] as
      | {
          id: string;
          state: string;
          counters: Record<string, number> | null;
          finished_at: Date | null;
          mode: string;
          scope_sha256: string | null;
        }
      | undefined;

    if (!runRow) {
      throw new CallbackAbort('not_found');
    }

    const requestedState = data.state ?? runRow.state;
    const isFinal = isFinalCallback(data);

    // Guarda (achado 3 do Corvo, decisão do dono): 'error' final só se aceita
    // vindo de pending/running. Fica ANTES de qualquer escrita: a transação do
    // withTenant commita ao retornar (não faz rollback), então um 409 depois dos
    // inserts gravaria coverage/phases/findings. Retry do 'error' num run 'error'
    // é replay legítimo e segue (200, idempotente).
    if (isFinal && requestedState === 'error' && runRow.state === 'done') {
      throw new CallbackAbort('state_conflict');
    }

    const existingCoverage = await tx
      .select({ id: coverage.id })
      .from(coverage)
      .where(and(eq(coverage.runId, data.runId), eq(coverage.stage, data.stage)))
      .limit(1);

    const existingPhaseRes = await tx.execute(sql`
      SELECT state, counters FROM phases
      WHERE run_id = ${data.runId}::uuid AND name = ${data.stage}
      LIMIT 1
    `);
    const existingPhase = existingPhaseRes.rows[0] as
      | { state: string; counters: Record<string, number> | null }
      | undefined;
    const existingPhaseState = existingPhase?.state;
    const isTransitionFromActive =
      (existingPhaseState === 'running' || existingPhaseState === 'pending') &&
      (data.state === 'done' || data.state === 'error' || isFinal);

    // O progresso ao vivo grava coverage + fase(done) com counters vazios antes do
    // callback final da fase. Esse callback (authoritative, com counters/totais)
    // ainda tem de atualizar cobertura/contadores e, na última fase, fechar o run
    // e gravar os achados. Só um callback já finalizado ou um run já fechado é replay.
    const liveDoneOnly =
      existingPhaseState === 'done' &&
      Object.keys(existingPhase?.counters ?? {}).length === 0;
    const authoritative = isFinal || Object.keys(data.counters ?? {}).length > 0;
    const runAlreadyClosed =
      runRow.state === 'done' || runRow.state === 'error' || runRow.state === 'cancelled';
    const overwriteLiveDone = liveDoneOnly && authoritative && !runAlreadyClosed;

    if (existingCoverage.length > 0 && !isTransitionFromActive && !overwriteLiveDone) {
      return { status: 'idempotent' as const };
    }

    if (existingCoverage.length === 0) {
      await tx.insert(coverage).values({
        runId: data.runId,
        stage: data.stage,
        tested: data.coverage?.tested ?? 0,
        skipped: data.coverage?.skipped ?? 0,
        note: data.coverage?.note ?? null,
      });
    } else if (data.coverage) {
      await tx
        .update(coverage)
        .set({
          tested: data.coverage.tested,
          skipped: data.coverage.skipped,
          note: data.coverage.note ?? null,
        })
        .where(eq(coverage.id, existingCoverage[0]!.id));
    }

    const phaseFinishedAt =
      data.state === 'done' || data.state === 'error' ? new Date() : null;
    // Sem hora de início explícita, deriva-a da duração que o motor mediu.
    const phaseSeconds = Number(data.counters?.[`${data.stage}.seconds`] ?? 0);
    const phaseStartedAt = new Date(Date.now() - (Number.isFinite(phaseSeconds) ? phaseSeconds : 0) * 1000);
    await tx.execute(sql`
      INSERT INTO phases (org_id, run_id, name, ordinal, state, started_at, finished_at, counters)
      VALUES (
        ${data.orgId}::uuid,
        ${data.runId}::uuid,
        ${data.stage},
        ${phaseOrdinal(data.stage)},
        ${data.state ?? 'done'},
        ${phaseStartedAt},
        ${phaseFinishedAt},
        ${JSON.stringify(data.counters ?? {})}::jsonb
      )
      ON CONFLICT (run_id, name) DO UPDATE
        SET state = EXCLUDED.state,
            ordinal = EXCLUDED.ordinal,
            started_at = COALESCE(phases.started_at, EXCLUDED.started_at),
            finished_at = COALESCE(phases.finished_at, EXCLUDED.finished_at),
            counters = EXCLUDED.counters
    `);

    if (data.findings.length > 0) {
      await tx.insert(findings).values(
        data.findings.map((f) => ({
          runId: data.runId,
          orgId: data.orgId,
          severity: f.severity,
          cwe: f.cwe,
          cve: f.cve,
          endpoint: f.endpoint,
          confidence: f.confidence,
          title: f.title,
          evidencePath: f.evidencePath,
          remediation: f.remediation ?? null,
          detail: f.detail ?? {},
        })),
      );
    }

    // O run só termina no callback final; fases intermédias deixam-no 'running'.
    // Regra final (A2): error se o pedido é error, alguma fase do run está em error,
    // o motor saiu != 0 ou o scopeSha256 não é o do run; senão done.
    let nextState: string;
    if (runRow.state === 'done' || runRow.state === 'error' || runRow.state === 'cancelled') {
      nextState = runRow.state;
    } else if (!isFinal) {
      nextState = 'running';
    } else {
      const evidenceRows = await tx.execute(sql`
        SELECT count(*)::int AS n FROM evidence WHERE run_id = ${data.runId}::uuid
      `);
      const evidenceN = Number((evidenceRows.rows[0] as { n: number }).n);
      if (requestedState !== 'error' && (data.evidenceCount ?? 0) > evidenceN) {
        throw new CallbackAbort('evidence_incomplete');
      }
      const failedPhases = await tx.execute(sql`
        SELECT 1 FROM phases WHERE run_id = ${data.runId}::uuid AND state = 'error' LIMIT 1
      `);
      const failed =
        requestedState === 'error' ||
        failedPhases.rows.length > 0 ||
        (data.phases ?? []).some((p) => p.status === 'failed') ||
        (data.engineExitCode !== undefined && data.engineExitCode !== 0) ||
        (data.scopeSha256 !== undefined && data.scopeSha256 !== runRow.scope_sha256);
      nextState = failed ? 'error' : 'done';
    }

    const baseCounters =
      typeof runRow.counters === 'object' && runRow.counters !== null ? runRow.counters : {};
    const mergedCounters: Record<string, number> = {
      ...baseCounters,
      ...(data.counters ?? {}),
    };
    const existingFinishedAt = runRow.finished_at ? new Date(runRow.finished_at) : null;
    const nextFinishedAt =
      nextState === 'done' || nextState === 'error'
        ? (existingFinishedAt ?? new Date())
        : existingFinishedAt;

    await tx
      .update(runs)
      .set({
        state: nextState,
        counters: mergedCounters,
        finishedAt: nextFinishedAt,
      })
      .where(and(eq(runs.id, data.runId), eq(runs.orgId, data.orgId)));

    // Créditos: fechamento único na função SQL (settle em done, refund em error).
    // Idempotente — reserva que já fechou devolve 0. Só corre na transição final.
    let creditClosed: number | null = null;
    if ((nextState === 'done' || nextState === 'error') && runRow.mode !== 'fixture') {
      const closed = await tx.execute(sql`
        SELECT credit_close_run(
          ${data.runId}::uuid,
          ${nextState},
          ${data.orgId}::uuid
        ) AS amount
      `);
      creditClosed = Number((closed.rows[0] as { amount: number }).amount);
    }

    await append(
      {
        orgId: data.orgId,
        actorId: null,
        action: 'run.callback',
        payload: {
          runId: data.runId,
          stage: data.stage,
          state: nextState,
          findingsCount: data.findings.length,
        },
      },
      tx,
    );

    // Mutação de saldo é mutação de negócio: vai para o audit_log com a cadeia de hash.
    if (creditClosed !== null && creditClosed > 0) {
      await append(
        {
          orgId: data.orgId,
          actorId: null,
          action: nextState === 'error' ? 'credit.refund' : 'credit.settle',
          payload: { runId: data.runId, amount: creditClosed },
        },
        tx,
      );
    }

    await markNonceStatus(tx, nonce, 200);

    return { status: 'updated' as const };
  });
}
