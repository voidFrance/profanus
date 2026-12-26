import { domainToASCII } from 'node:url';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';
import { assets, authorizations, runRequests, runs } from '../db/schema.ts';
import { append } from './audit.ts';
import { assertRunAuthorized, AuthorizationGateError } from './authorization.ts';
import { resolveLetterVersion } from './authorization-letter.ts';
import { currentTerms } from './consent.ts';
import { InsufficientCreditsError, reserveForRun } from './credits.ts';
import { IntakeError, intakeAudit, parseIntake } from './intake.ts';
import { canonicalScope, scopeSha256, scopeTimestamp, type Scope } from './scope.ts';

export type RunProfile = 'quick' | 'standard' | 'deep' | 'avulso';

const RUN_PROFILES: readonly RunProfile[] = ['quick', 'standard', 'deep', 'avulso'];

function asProfile(value: string | null | undefined): RunProfile | null {
  return RUN_PROFILES.includes(value as RunProfile) ? (value as RunProfile) : null;
}
export type RunMode = 'live' | 'fixture';

export type FulfillErrorCode =
  | AuthorizationGateError['code']
  | 'limit_active'
  | 'limit_period'
  | 'intake_required'
  | 'request_state'
  | 'insufficient_credits'
  | 'fixture_disabled'
  | 'request_not_found'
  | 'asset_not_found';

export class FulfillError extends Error {
  readonly code: FulfillErrorCode;
  readonly detail: Record<string, unknown>;
  constructor(code: FulfillErrorCode, message: string, detail: Record<string, unknown> = {}) {
    super(message);
    this.name = 'FulfillError';
    this.code = code;
    this.detail = detail;
  }
}

export class OpenRequestExistsError extends Error {
  constructor() {
    super('Já existe um pedido aberto para este ativo');
    this.name = 'OpenRequestExistsError';
  }
}

function intFromEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw || !/^\d{1,6}$/.test(raw)) return fallback;
  return Number(raw);
}

export function fixtureRunsAllowed(): boolean {
  return process.env.PROFANUS_ALLOW_FIXTURE_RUNS === '1';
}

export type RunApprovalMode = 'auto' | 'operator';

/** Modo de disparo de POST /api/runs: auto (default) cria o run direto; operator abre pedido. */
export function runApprovalMode(): RunApprovalMode {
  return (process.env.PROFANUS_RUN_APPROVAL ?? '').trim().toLowerCase() === 'operator'
    ? 'operator'
    : 'auto';
}

export interface CreateRequestInput {
  orgId: string;
  assetId: string;
  profile: RunProfile;
  kind: 'scan' | 'retest';
  retestOf?: string | null | undefined;
  note?: string | null | undefined;
  requestedBy: string | null;
  intake?: unknown;
}

/**
 * Cria um pedido (nunca um run). Devolve null se o ativo não existe para o tenant
 * (RLS) e lança OpenRequestExistsError se já há pedido aberto (índice parcial único).
 */
export async function createRunRequest(
  tx: DbTransaction,
  input: CreateRequestInput,
): Promise<{ id: string; state: 'requested' } | null> {
  const [asset] = await tx
    .select({ id: assets.id, kind: assets.kind, value: assets.value })
    .from(assets)
    .where(eq(assets.id, input.assetId))
    .limit(1);
  if (!asset) return null;

  let profile = input.profile;
  let intake: Record<string, unknown> | null = null;

  if (input.kind === 'retest' && !input.retestOf) {
    throw new IntakeError('retestOf', 'diga qual varredura refazer');
  }

  if (input.retestOf) {
    const [origin] = await tx
      .select({ assetId: runs.assetId, profile: runs.profile, intake: runs.intake })
      .from(runs)
      .where(eq(runs.id, input.retestOf))
      .limit(1);
    if (!origin || origin.assetId !== input.assetId) return null;
    if (input.kind === 'retest') {
      const copied = asProfile(origin.profile);
      if (copied) profile = copied;
      intake = origin.intake ?? null;
    }
  }

  if (input.kind !== 'retest') {
    const rawIntake = input.intake ?? (profile === 'avulso' ? { classes: ['public'], accounts: [] } : null);
    if (rawIntake != null) {
      const host = asset.kind === 'ip'
        ? asset.value.trim()
        : domainToASCII(asset.value.trim().replace(/\.$/, '').toLowerCase());
      if (!host) throw new IntakeError('asset', 'ativo com host inválido');
      const parsed = parseIntake(rawIntake, host);
      intake = parsed ? (parsed as unknown as Record<string, unknown>) : null;
    }
  }

  const inserted = await tx
    .insert(runRequests)
    .values({
      orgId: input.orgId,
      assetId: input.assetId,
      kind: input.kind,
      retestOf: input.retestOf ?? null,
      profile,
      note: input.note ?? null,
      intake,
      requestedBy: input.requestedBy,
    })
    .onConflictDoNothing()
    .returning({ id: runRequests.id });
  const row = inserted[0];
  if (!row) throw new OpenRequestExistsError();

  await append(
    {
      orgId: input.orgId,
      actorId: input.requestedBy,
      action: 'run_request.create',
      payload: {
        requestId: row.id,
        assetId: input.assetId,
        kind: input.kind,
        profile,
        retestOf: input.retestOf ?? null,
        intake: input.kind === 'retest'
          ? {
              surface: intake && typeof intake.surface === 'object' && intake.surface
                ? Object.keys(intake.surface as object)
                : [],
            }
          : intakeAudit(input.intake),
      },
    },
    tx,
  );
  return { id: row.id, state: 'requested' };
}

/** active (pending+running) e criados nos últimos 30 dias, sob lock consultivo por org. */
export async function assertOrgLimits(tx: DbTransaction, orgId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`org-runs:${orgId}`}))`);
  const maxActive = intFromEnv('PROFANUS_ORG_MAX_ACTIVE', 1);
  const maxPeriod = intFromEnv('PROFANUS_ORG_MAX_RUNS_30D', 10);
  const res = await tx.execute(sql`
    SELECT
      count(*) FILTER (WHERE state IN ('pending', 'running'))::int AS active,
      count(*) FILTER (WHERE started_at > now() - interval '30 days')::int AS period
    FROM runs
    WHERE org_id = ${orgId}::uuid
  `);
  const row = res.rows[0] as { active: number; period: number };
  // maxActive <= 0 => sem teto de runs ativos por org (PROFANUS_ORG_MAX_ACTIVE=0).
  if (maxActive > 0 && row.active >= maxActive) {
    throw new FulfillError('limit_active', 'Limite de runs ativos da organização atingido', {
      active: row.active,
      max: maxActive,
    });
  }
  if (row.period >= maxPeriod) {
    throw new FulfillError('limit_period', 'Limite de runs dos últimos 30 dias atingido', {
      used: row.period,
      max: maxPeriod,
    });
  }
}

const DEFAULT_METHODS = ['GET', 'HEAD'];
const HTTP_METHODS = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

/** Verbo HTTP vai em maiúsculas; nome de classe fica minúsculo (o motor aceita os dois). */
function normalizeMethod(raw: string): string {
  const value = raw.trim();
  const upper = value.toUpperCase();
  return HTTP_METHODS.has(upper) ? upper : value.toLowerCase();
}

export interface FulfillResult {
  runId: string;
  scopeSha256: string;
}

export interface DirectRunInput {
  orgId: string;
  assetId: string;
  profile: RunProfile;
  kind?: 'scan' | 'retest' | undefined;
  retestOf?: string | null | undefined;
  actorId: string | null;
  intake?: unknown;
  mode?: RunMode | undefined;
  now?: Date | undefined;
}

interface AssetRowForRun {
  id: string;
  orgId: string;
  kind: string;
  value: string;
  verifiedAt: Date | null;
  verificationExpiresAt: Date | null;
  verifiedIp: string | null;
}

async function createRunRowAndReserve(
  tx: DbTransaction,
  input: {
    orgId: string;
    asset: AssetRowForRun;
    profile: RunProfile;
    actorId: string | null;
    intake: Record<string, unknown> | null;
    mode: RunMode;
    now: Date;
  },
): Promise<FulfillResult> {
  const { orgId, asset, profile, actorId, intake, mode, now } = input;
  const authorizationId = await assertRunAuthorized(tx, asset, actorId, now);
  await assertOrgLimits(tx, orgId);

  const runId = randomUUID();

  const [auth] = await tx
    .select()
    .from(authorizations)
    .where(eq(authorizations.id, authorizationId))
    .limit(1);
  if (!auth) throw new FulfillError('authorization_missing', 'Autorização vigente não encontrada');

  const termsVersion = auth.termsVersion ?? (await currentTerms('terms', tx)).version;
  const letterVersion = await resolveLetterVersion(termsVersion, auth.letterVersion);
  const assetKind = asset.kind === 'ip' ? 'ip' : 'domain';
  const host = assetKind === 'ip' ? asset.value.trim() : domainToASCII(asset.value.trim().replace(/\.$/, '').toLowerCase());
  if (!host) throw new FulfillError('asset_not_found', 'Ativo com host inválido');

  const effectiveIntake =
    intake == null && profile === 'avulso'
      ? ({ classes: ['public'], base: `https://${host}`, accounts: [], surface: {} } as Record<string, unknown>)
      : intake;
  if (mode === 'live' && (!Array.isArray(effectiveIntake?.classes) || !effectiveIntake.classes.length ||
      effectiveIntake.base !== `https://${host}`)) {
    throw new FulfillError('intake_required', 'Preencha o formulário para este ativo antes da execução.');
  }
  // Hash do JSONB normalizado pelo mesmo banco usado no claim, sem copiar credenciais.
  const intakeDigest = effectiveIntake == null ? null : (await tx.execute(sql`
    SELECT encode(sha256(convert_to(${JSON.stringify(effectiveIntake)}::jsonb::text, 'UTF8')), 'hex') AS digest
  `)).rows[0]!.digest as string;
  const scope: Scope = {
    ...(intakeDigest ? { intake_sha256: intakeDigest } : {}),
    v: 1,
    run_id: runId,
    org_id: orgId,
    asset_id: asset.id,
    authorization_id: authorizationId,
    mode,
    profile,
    asset_kind: assetKind,
    host,
    verified_ips: asset.verifiedIp ? [asset.verifiedIp] : [],
    ports: [80, 443],
    methods: auth.methods.length > 0
      ? [...new Set(auth.methods.map(normalizeMethod).filter(Boolean))].sort()
      : DEFAULT_METHODS,
    exclusions: [...auth.exclusions],
    max_rps: auth.maxRps,
    window_from: scopeTimestamp(auth.windowFrom),
    window_to: scopeTimestamp(auth.windowTo),
    issued_at: scopeTimestamp(now),
    terms_version: termsVersion,
    letter_version: letterVersion,
  };
  const canonical = canonicalScope(scope);
  const sha = scopeSha256(scope);

  await tx.insert(runs).values({
    id: runId,
    orgId,
    assetId: asset.id,
    state: 'pending',
    profile,
    mode,
    counters: {},
    authorizationId,
    scopeSha256: sha,
    scopeCanonical: canonical,
    intake: effectiveIntake,
  });

  // credit_reservations.run_id tem FK imediata para runs: a reserva vem logo após o
  // insert, na mesma transação (falha de saldo desfaz o run). Fixture não reserva nada.
  if (mode === 'live') {
    await reserveForRunChecked(tx, orgId, runId, profile);
  }

  return { runId, scopeSha256: sha };
}

/**
 * Cria o run diretamente na transação do chamador (modo auto): valida termos, posse,
 * autorização, limites da org, copia profile/intake em retest, grava o run com
 * scope canônico e reserva os créditos atomicamente. Também marca como fulfilled
 * pedidos antigos pendentes do mesmo ativo. Devolve null se o ativo não existe.
 */
export async function createDirectRun(
  tx: DbTransaction,
  input: DirectRunInput,
): Promise<FulfillResult | null> {
  const mode = input.mode ?? 'live';
  const kind = input.kind ?? 'scan';
  const now = input.now ?? new Date();
  if (mode === 'fixture' && !fixtureRunsAllowed()) {
    throw new FulfillError('fixture_disabled', 'Runs de fixture exigem PROFANUS_ALLOW_FIXTURE_RUNS=1');
  }

  const [asset] = await tx
    .select({
      id: assets.id,
      orgId: assets.orgId,
      kind: assets.kind,
      value: assets.value,
      verifiedAt: assets.verifiedAt,
      verificationExpiresAt: assets.verificationExpiresAt,
      verifiedIp: assets.verifiedIp,
    })
    .from(assets)
    .where(eq(assets.id, input.assetId))
    .limit(1);
  if (!asset) return null;

  let profile = input.profile;
  let intake: Record<string, unknown> | null = null;

  if (kind === 'retest' && input.retestOf) {
    const [origin] = await tx
      .select({ assetId: runs.assetId, profile: runs.profile, intake: runs.intake })
      .from(runs)
      .where(eq(runs.id, input.retestOf))
      .limit(1);
    if (!origin || origin.assetId !== input.assetId) return null;
    const copied = asProfile(origin.profile);
    if (copied) profile = copied;
    intake = origin.intake ?? null;
  } else if (kind !== 'retest' && input.intake != null) {
    const host = asset.kind === 'ip'
      ? asset.value.trim()
      : domainToASCII(asset.value.trim().replace(/\.$/, '').toLowerCase());
    if (!host) throw new IntakeError('asset', 'ativo com host inválido');
    const parsed = parseIntake(input.intake, host);
    intake = parsed ? (parsed as unknown as Record<string, unknown>) : null;
  }

  const created = await createRunRowAndReserve(tx, {
    orgId: input.orgId,
    asset,
    profile,
    actorId: input.actorId,
    intake,
    mode,
    now,
  });

  // Limpa eventual pedido antigo pendente do mesmo ativo para não travar a UI.
  await tx.execute(sql`
    UPDATE run_requests
       SET state = 'fulfilled',
           run_id = ${created.runId}::uuid,
           decided_at = ${now},
           updated_at = ${now}
     WHERE org_id = ${input.orgId}::uuid
       AND asset_id = ${asset.id}::uuid
       AND state IN ('requested', 'accepted')
  `);

  await append(
    {
      orgId: input.orgId,
      actorId: input.actorId,
      action: kind === 'retest' ? 'run.retest' : 'run.create',
      payload: {
        runId: created.runId,
        assetId: asset.id,
        profile,
        kind,
        retestOf: input.retestOf ?? null,
        mode,
        scopeSha256: created.scopeSha256,
      },
    },
    tx,
  );
  return created;
}

/**
 * Operador aceita um pedido: UMA transação, na ordem do contrato A4. Qualquer lançamento
 * (FulfillError, AuthorizationGateError, InsufficientCreditsError) desfaz tudo e o
 * pedido fica como estava.
 */
export async function fulfillRunRequest(
  tx: DbTransaction,
  orgId: string,
  requestId: string,
  operator: string,
  mode: RunMode,
  now: Date = new Date(),
): Promise<FulfillResult> {
  if (mode === 'fixture' && !fixtureRunsAllowed()) {
    throw new FulfillError('fixture_disabled', 'Runs de fixture exigem PROFANUS_ALLOW_FIXTURE_RUNS=1');
  }

  const lockedRes = await tx.execute(sql`
    SELECT id, asset_id, profile, state, requested_by, intake
    FROM run_requests WHERE id = ${requestId}::uuid FOR UPDATE
  `);
  const request = lockedRes.rows[0] as
    | {
        id: string;
        asset_id: string;
        profile: RunProfile;
        state: string;
        requested_by: string | null;
        intake: Record<string, unknown> | null;
      }
    | undefined;
  if (!request) throw new FulfillError('request_not_found', 'Pedido não encontrado');
  if (request.state !== 'requested' && request.state !== 'accepted') {
    throw new FulfillError('request_state', 'Pedido já decidido', { state: request.state });
  }

  const [asset] = await tx
    .select({
      id: assets.id,
      orgId: assets.orgId,
      kind: assets.kind,
      value: assets.value,
      verifiedAt: assets.verifiedAt,
      verificationExpiresAt: assets.verificationExpiresAt,
      verifiedIp: assets.verifiedIp,
    })
    .from(assets)
    .where(eq(assets.id, request.asset_id))
    .limit(1);
  if (!asset) throw new FulfillError('asset_not_found', 'Ativo não encontrado');

  const { runId, scopeSha256: sha } = await createRunRowAndReserve(tx, {
    orgId,
    asset,
    profile: request.profile,
    actorId: request.requested_by,
    intake: request.intake,
    mode,
    now,
  });

  await tx
    .update(runRequests)
    .set({
      state: 'fulfilled',
      runId,
      decidedBy: operator,
      decidedAt: now,
      updatedAt: now,
    })
    .where(eq(runRequests.id, requestId));

  await append(
    {
      orgId,
      actorId: null,
      action: 'run_request.fulfill',
      payload: { requestId, runId, operator, mode, scopeSha256: sha },
    },
    tx,
  );
  return { runId, scopeSha256: sha };
}

async function reserveForRunChecked(
  tx: DbTransaction,
  orgId: string,
  runId: string,
  profile: string,
): Promise<void> {
  try {
    await reserveForRun(tx, orgId, runId, profile);
  } catch (err) {
    if (err instanceof InsufficientCreditsError) {
      throw new FulfillError('insufficient_credits', 'Saldo de créditos insuficiente', {
        required: err.required,
        balance: err.balance,
      });
    }
    throw err;
  }
}
