import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { coverage, findings, runs } from '@/db/schema';
import { apiError } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { HMAC_SIG_HEADER, HMAC_TS_HEADER, verify } from '@/lib/hmac';
import { bodyErrorResponse, LIMITS, readText } from '@/lib/limits';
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
});

/** Ordinal da fase: e0→0 … e5→5; 'worker' e nomes livres vão para o fim. */
function phaseOrdinal(stage: string): number {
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
  let rawBody: string;
  try {
    rawBody = await readText(request, LIMITS.callback);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return res;
    return validationErrorResponse([{ field: 'body', message: 'Invalid request body' }], 400);
  }

  const ts = request.headers.get(HMAC_TS_HEADER) ?? '';
  const sig = request.headers.get(HMAC_SIG_HEADER) ?? '';
  if (!ts || !sig) {
    return apiError('unauthorized', 'Missing HMAC headers', 401);
  }

  const hmacResult = await verify(rawBody, ts, sig);
  if (!hmacResult.ok) {
    return apiError('unauthorized', 'Invalid HMAC signature', 401, {
      reason: hmacResult.reason,
    });
  }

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

  const outcome = await withTenant(data.orgId, async (tx) => {
    const runRes = await tx.execute(sql`
      SELECT id, state, counters, finished_at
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
        }
      | undefined;

    if (!runRow) {
      return { status: 'not_found' as const };
    }

    const requestedState = data.state ?? runRow.state;
    const isFinal =
      data.final ??
      (data.state === 'error' || data.stage === 'e5' || data.stage === 'worker');

    // Guarda (achado 3 do Corvo, decisão do dono): 'error' final só se aceita
    // vindo de pending/running. Fica ANTES de qualquer escrita: a transação do
    // withTenant commita ao retornar (não faz rollback), então um 409 depois dos
    // inserts gravaria coverage/phases/findings. Retry do 'error' num run 'error'
    // é replay legítimo e segue (200, idempotente).
    if (isFinal && requestedState === 'error' && runRow.state === 'done') {
      return { status: 'state_conflict' as const };
    }

    const existingCoverage = await tx
      .select({ id: coverage.id })
      .from(coverage)
      .where(and(eq(coverage.runId, data.runId), eq(coverage.stage, data.stage)))
      .limit(1);

    if (existingCoverage.length > 0) {
      return { status: 'idempotent' as const };
    }

    await tx.insert(coverage).values({
      runId: data.runId,
      stage: data.stage,
      tested: data.coverage?.tested ?? 0,
      skipped: data.coverage?.skipped ?? 0,
      note: data.coverage?.note ?? null,
    });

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
    let nextState: string;
    if (runRow.state === 'done' || runRow.state === 'error') {
      nextState = runRow.state;
    } else if (!isFinal) {
      nextState = 'running';
    } else {
      nextState = requestedState === 'error' ? 'error' : 'done';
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
    if (nextState === 'done' || nextState === 'error') {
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

    return {
      status: 'updated' as const,
      insertedFindings: data.findings.length,
    };
  });

  if (outcome.status === 'not_found') {
    return apiError('not_found', 'Run not found', 404);
  }
  if (outcome.status === 'state_conflict') {
    return apiError('conflict', 'Run already finished as done; final error rejected', 409);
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
