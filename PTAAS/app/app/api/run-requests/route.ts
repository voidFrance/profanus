import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { runRequests } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import {
  IdempotencyConflictError,
  InvalidIdempotencyKeyError,
  idempotencyKeyFrom,
  requestHashOf,
  withIdempotency,
} from '@/lib/idempotency';
import { LIMITS } from '@/lib/limits';
import { getClientIp, limitApiKey, limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { AuthorizationGateError } from '@/lib/authorization';
import { createRunRequest, FulfillError, OpenRequestExistsError } from '@/lib/run-requests';
import { parseBodyLimited } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const createSchema = z.object({
  assetId: z.string().uuid(),
  profile: z.enum(['quick', 'standard', 'deep']).default('standard'),
  kind: z.enum(['scan', 'retest']).default('scan'),
  retestOf: z.string().uuid().optional(),
  note: z.string().trim().max(2000).optional(),
});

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
    const rows = await withTenant(auth.orgId, (tx) =>
      tx
        .select({
          id: runRequests.id,
          assetId: runRequests.assetId,
          kind: runRequests.kind,
          profile: runRequests.profile,
          state: runRequests.state,
          runId: runRequests.runId,
          decisionReason: runRequests.decisionReason,
          createdAt: runRequests.createdAt,
        })
        .from(runRequests)
        .where(eq(runRequests.orgId, auth.orgId))
        .orderBy(desc(runRequests.createdAt))
        .limit(50),
    );
    return NextResponse.json({ requests: rows }, { status: 200, headers: NO_STORE });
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

  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'run-requests:create', 6, 3600)
      : await limitIpAndUser({
          scope: 'run-requests:create',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 6,
          ipMax: 20,
          windowSec: 3600,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const parsed = await parseBodyLimited(request, createSchema, LIMITS.assets);
  if (!parsed.ok) return parsed.response;

  let idempotencyKey: string | null;
  try {
    idempotencyKey = idempotencyKeyFrom(request);
  } catch (err) {
    if (err instanceof InvalidIdempotencyKeyError) return apiError('bad_request', err.message, 400);
    throw err;
  }

  try {
    const result = await withIdempotency({
      orgId: auth.orgId,
      route: 'run-requests.create',
      key: idempotencyKey,
      requestHash: requestHashOf(parsed.data),
      run: (tx) =>
        createRunRequest(tx, {
          orgId: auth.orgId,
          requestedBy: auth.actorId,
          prevalidate: true,
          ...parsed.data,
        }),
    });
    if (result.value === null) return notFound('Asset not found');
    return NextResponse.json(result.value, {
      status: result.replayed ? 200 : 201,
      headers: NO_STORE,
    });
  } catch (err) {
    if (err instanceof AuthorizationGateError) {
      return apiError(err.code, err.message, 409, err.detail);
    }
    if (err instanceof FulfillError) {
      if (err.code === 'insufficient_credits') {
        return apiError('insufficient_credits', err.message, 409, err.detail);
      }
      return apiError('conflict', err.message, 409, { ...err.detail, code: err.code });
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
