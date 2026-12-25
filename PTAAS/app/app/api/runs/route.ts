import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { runs } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';
import { LIMITS } from '@/lib/limits';
import { AuthorizationGateError } from '@/lib/authorization';
import { IntakeError } from '@/lib/intake';
import {
  createDirectRun,
  createRunRequest,
  FulfillError,
  OpenRequestExistsError,
  runApprovalMode,
} from '@/lib/run-requests';
import {
  IdempotencyConflictError,
  InvalidIdempotencyKeyError,
  idempotencyKeyFrom,
  requestHashOf,
  withIdempotency,
} from '@/lib/idempotency';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const createRunSchema = z.object({
  assetId: z.string().uuid(),
  /** Orçamento do motor (e o custo em créditos): avulso 50 / quick 5 / standard 15 / deep 40. */
  profile: z.enum(['avulso', 'quick', 'standard', 'deep']).default('standard'),
  /** scan (default) ou retest de um run anterior do mesmo ativo. */
  kind: z.enum(['scan', 'retest']).default('scan'),
  retestOf: z.string().uuid().optional(),
  /** O que o dono quer testar. Ausente = superfície pública, o run de hoje. */
  intake: z.unknown().optional(),
});

const runColumns = {
  id: runs.id,
  orgId: runs.orgId,
  assetId: runs.assetId,
  state: runs.state,
  startedAt: runs.startedAt,
  finishedAt: runs.finishedAt,
  counters: runs.counters,
};

async function enforceRateLimit(
  request: Request,
  auth: RequestAuth,
  scope: string,
  limits: { userMax: number; ipMax: number; keyMax: number; windowSec: number },
): Promise<Response | null> {
  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, scope, limits.keyMax, limits.windowSec)
      : await limitIpAndUser({
          scope,
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: limits.userMax,
          ipMax: limits.ipMax,
          windowSec: limits.windowSec,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);
  return null;
}

async function authenticate(
  request: Request,
  scope: 'read' | 'write',
): Promise<RequestAuth | Response> {
  try {
    return await requireRequestAuth(request, { scope });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
}

export async function GET(request: Request) {
  const auth = await authenticate(request, 'read');
  if (auth instanceof Response) return auth;

  try {
    const limited = await enforceRateLimit(request, auth, 'runs:list', {
      userMax: 240,
      ipMax: 480,
      keyMax: 240,
      windowSec: 60,
    });
    if (limited) return limited;

    const rows = await withTenant(auth.orgId, async (tx) =>
      tx
        .select(runColumns)
        .from(runs)
        .where(eq(runs.orgId, auth.orgId))
        .orderBy(desc(runs.startedAt))
        .limit(20),
    );

    return NextResponse.json({ runs: rows }, { status: 200, headers: NO_STORE });
  } catch {
    return internalError();
  }
}

export async function POST(request: Request) {
  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const auth = await authenticate(request, 'write');
  if (auth instanceof Response) return auth;

  const limited = await enforceRateLimit(request, auth, 'runs:create', {
    userMax: 6,
    ipMax: 20,
    keyMax: 6,
    windowSec: 3600,
  });
  if (limited) return limited;

  const parsed = await parseBodyLimited(request, createRunSchema, LIMITS.assets);
  if (!parsed.ok) return parsed.response;

  let idempotencyKey: string | null;
  try {
    idempotencyKey = idempotencyKeyFrom(request);
  } catch (err) {
    if (err instanceof InvalidIdempotencyKeyError) {
      return apiError('bad_request', err.message, 400);
    }
    throw err;
  }

  const { orgId, actorId } = auth;

  if (runApprovalMode() === 'operator') {
    // Modo operador (PROFANUS_RUN_APPROVAL=operator): abre pedido para aprovação fora da banda.
    try {
      const result = await withIdempotency({
        orgId,
        route: 'runs.create',
        key: idempotencyKey,
        requestHash: requestHashOf(parsed.data),
        run: (tx) =>
          createRunRequest(tx, {
            orgId,
            assetId: parsed.data.assetId,
            profile: parsed.data.profile,
            kind: parsed.data.kind,
            retestOf: parsed.data.retestOf,
            requestedBy: actorId,
            intake: parsed.data.intake,
          }),
      });

      if (result.value === null) return notFound('Asset not found');

      return NextResponse.json(
        { requestId: result.value.id, state: result.value.state },
        { status: 202, headers: NO_STORE },
      );
    } catch (err) {
      if (err instanceof IntakeError) {
        return apiError('validation_failed', err.message, 400, { field: err.field });
      }
      if (err instanceof OpenRequestExistsError) {
        return apiError('conflict', err.message, 409, { code: 'open_request_exists' });
      }
      if (err instanceof IdempotencyConflictError) {
        return apiError('idempotency_conflict', err.message, 409);
      }
      return internalError();
    }
  }

  // Modo auto (default): valida termos, posse, autorização, limites e créditos e cria o run direto.
  try {
    const result = await withIdempotency({
      orgId,
      route: 'runs.create',
      key: idempotencyKey,
      requestHash: requestHashOf(parsed.data),
      run: (tx) =>
        createDirectRun(tx, {
          orgId,
          assetId: parsed.data.assetId,
          profile: parsed.data.profile,
          kind: parsed.data.kind,
          retestOf: parsed.data.retestOf,
          actorId,
          intake: parsed.data.intake,
        }),
    });

    if (result.value === null) return notFound('Asset not found');

    return NextResponse.json(
      { runId: result.value.runId, state: 'pending', scopeSha256: result.value.scopeSha256 },
      { status: result.replayed ? 200 : 201, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof IntakeError) {
      return apiError('validation_failed', err.message, 400, { field: err.field });
    }
    if (err instanceof AuthorizationGateError) {
      return apiError(err.code, err.message, 409, err.detail);
    }
    if (err instanceof FulfillError) {
      if (err.code === 'insufficient_credits') {
        return apiError('insufficient_credits', err.message, 409, err.detail);
      }
      return apiError('conflict', err.message, 409, { ...err.detail, code: err.code });
    }
    if (err instanceof IdempotencyConflictError) {
      return apiError('idempotency_conflict', err.message, 409);
    }
    return internalError();
  }
}
