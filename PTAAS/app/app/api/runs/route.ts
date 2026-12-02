import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets, runs } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import {
  AuthorizationGateError,
  assertRunAuthorized,
  authorizationRequired,
} from '@/lib/authorization';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { InsufficientCreditsError, DuplicateReservationError, reserveForRun } from '@/lib/credits';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';
import { LIMITS } from '@/lib/limits';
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
  /** Orçamento do motor (e o custo em créditos): quick 5 / standard 15 / deep 40. */
  profile: z.enum(['quick', 'standard', 'deep']).default('standard'),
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

  try {
    const result = await withIdempotency({
      orgId,
      route: 'runs.create',
      key: idempotencyKey,
      requestHash: requestHashOf(parsed.data),
      run: async (tx) => {
        const [asset] = await tx
          .select({
            id: assets.id,
            orgId: assets.orgId,
            value: assets.value,
            verifiedAt: assets.verifiedAt,
            verificationExpiresAt: assets.verificationExpiresAt,
          })
          .from(assets)
          .where(eq(assets.id, parsed.data.assetId))
          .limit(1);
        // RLS esconde ativos de outra org: para quem pergunta, é "não existe" (404).
        if (!asset) return null;

        // Portão F1, antes do insert e da reserva: lança → rollback de tudo e a
        // Idempotency-Key não é gravada (withIdempotency só grava após run retornar).
        const authorizationId = authorizationRequired()
          ? await assertRunAuthorized(tx, asset, actorId)
          : null;

        const [run] = await tx
          .insert(runs)
          .values({
            orgId,
            assetId: asset.id,
            state: 'pending',
            profile: parsed.data.profile,
            counters: {},
            authorizationId,
          })
          .returning(runColumns);
        if (!run) throw new Error('Failed to create run');

        // Débito na reserva, na mesma transação: saldo insuficiente rola o run de volta.
        const credit = await reserveForRun(tx, orgId, run.id, parsed.data.profile);

        await append(
          {
            orgId,
            actorId,
            action: 'run.create',
            payload: {
              runId: run.id,
              assetId: asset.id,
              assetValue: asset.value,
              verified: asset.verifiedAt !== null,
              verificationExpiresAt: asset.verificationExpiresAt?.toISOString() ?? null,
              authorizationId,
              profile: parsed.data.profile,
            },
          },
          tx,
        );

        await append(
          {
            orgId,
            actorId,
            action: 'credit.reserve',
            payload: { runId: run.id, cost: credit.cost, balance: credit.balance },
          },
          tx,
        );

        return { run, credit };
      },
    });

    if (result.value === null) return notFound('Asset not found');

    return NextResponse.json(
      { run: result.value.run, credits: result.value.credit },
      { status: result.replayed ? 200 : 201, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof AuthorizationGateError) {
      // A tx rolou de volta (inclusive o audit). A recusa fica no rastro numa tx
      // própria; falha do audit não troca o 409 por 500.
      await append({
        orgId,
        actorId,
        action: 'run.refused',
        payload: { assetId: parsed.data.assetId, code: err.code, ...err.detail },
      }).catch(() => undefined);
      return apiError(err.code, err.message, 409, err.detail);
    }
    if (err instanceof IdempotencyConflictError) {
      return apiError('idempotency_conflict', err.message, 409);
    }
    if (err instanceof InsufficientCreditsError) {
      return apiError('insufficient_credits', 'Saldo de creditos insuficiente para este run', 402, {
        required: err.required,
        balance: err.balance,
      });
    }
    if (err instanceof DuplicateReservationError) {
      return apiError('conflict', 'Run ja possui reserva de creditos', 409);
    }
    return internalError();
  }
}
