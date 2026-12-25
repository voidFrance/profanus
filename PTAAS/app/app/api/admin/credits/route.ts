/**
 * POST /api/admin/credits — concede ou estorna crédito de uma org, com motivo.
 *
 * É a ação que hoje só existe em psql. O saldo continua sendo um UPDATE
 * atômico dentro da transação do tenant (lib/admin.ts): o admin não tem
 * atalho que possa furar o saldo, e o ajuste fica no credit_transactions e
 * no audit_log. Exige Idempotency-Key (sem ela, 400): mesma chave + mesmo corpo
 * devolve o resultado original; mesma chave + corpo diferente, 409.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  adjustCredits,
  CreditRangeError,
  InsufficientBalanceError,
  isAdminRequest,
  OrgNotFoundError,
} from '@/lib/admin';
import { apiError, forbidden, internalError, unauthorized } from '@/lib/api-error';
import { isAdminIpAllowed, resolveAdminClientIp } from '@/lib/admin-ip';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import {
  IdempotencyConflictError,
  idempotencyKeyFrom,
  InvalidIdempotencyKeyError,
} from '@/lib/idempotency';
import { LIMITS } from '@/lib/limits';
import { getClientIp, limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

/** Teto de um ajuste manual: 1 milhão de créditos (~32 anos do plano Operado).
 *  Sem ele, um único POST põe o saldo no limite do int4 (2.147.483.647) — e
 *  repetir estoura a coluna e vira 500. */
const MAX_ADJUSTMENT = 1_000_000;

const Body = z.object({
  orgId: z.string().uuid(),
  delta: z
    .number()
    .int()
    .min(-MAX_ADJUSTMENT)
    .max(MAX_ADJUSTMENT)
    .refine((v) => v !== 0, 'delta não pode ser zero'),
  reason: z.string().trim().min(3).max(200),
});

export async function POST(request: Request) {
  if (!isAdminIpAllowed(resolveAdminClientIp(request.headers))) {
    return apiError('not_found', 'Not found', 404);
  }
  let auth: RequestAuth | Response;
  try {
    auth = await requireRequestAuth(request, { scope: 'write' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
  if (auth instanceof Response) return auth;

  if (auth.via === 'session') {
    try {
      await requireCsrfForRequest(request);
    } catch (err) {
      if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
      throw err;
    }
  }

  if (!(await isAdminRequest(auth))) return forbidden('Forbidden: operador do sistema');

  const rl = await limitIpAndUser({
    scope: 'admin:credits',
    ip: getClientIp(request),
    userId: auth.userId,
    userMax: 60,
    ipMax: 120,
    windowSec: 60,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  let idempotencyKey: string | null;
  try {
    idempotencyKey = idempotencyKeyFrom(request);
  } catch (err) {
    if (err instanceof InvalidIdempotencyKeyError) {
      return apiError('bad_request', err.message, 400);
    }
    throw err;
  }
  if (!idempotencyKey) {
    return apiError('bad_request', 'Idempotency-Key header is required', 400);
  }

  const parsed = await parseBodyLimited(request, Body, LIMITS.default);
  if (!parsed.ok) return parsed.response;

  try {
    const { balance, replayed } = await adjustCredits(
      { userId: auth.actorId ?? auth.userId },
      { ...parsed.data, idempotencyKey },
    );
    // Replay devolve o resultado original (mesmo status e corpo), sem nova linha.
    return NextResponse.json(
      { ok: true, balance },
      { status: 201, headers: replayed ? { ...NO_STORE, 'Idempotent-Replayed': 'true' } : NO_STORE },
    );
  } catch (err) {
    // Mensagem de erro do banco nunca chega ao cliente: só os dois casos que
    // sabemos descrever viram 409; o resto é internal_error.
    if (err instanceof IdempotencyConflictError) {
      return apiError('idempotency_conflict', err.message, 409);
    }
    if (err instanceof OrgNotFoundError) return apiError('conflict', err.message, 409);
    if (err instanceof InsufficientBalanceError) return apiError('conflict', err.message, 409);
    if (err instanceof CreditRangeError) return apiError('conflict', err.message, 409);
    return internalError();
  }
}
