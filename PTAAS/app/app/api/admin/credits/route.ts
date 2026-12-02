/**
 * POST /api/admin/credits — concede ou estorna crédito de uma org, com motivo.
 *
 * É a ação que hoje só existe em psql. O saldo continua sendo um UPDATE
 * atômico dentro da transação do tenant (lib/admin.ts): o admin não tem
 * atalho que possa furar o saldo, e o ajuste fica no credit_transactions e
 * no audit_log.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adjustCredits, isAdminUser } from '@/lib/admin';
import { apiError, forbidden, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { LIMITS } from '@/lib/limits';
import { getClientIp, limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const Body = z.object({
  orgId: z.string().uuid(),
  delta: z.number().int().refine((v) => v !== 0, 'delta não pode ser zero'),
  reason: z.string().trim().min(3).max(200),
});

export async function POST(request: Request) {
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

  if (!(await isAdminUser(auth.userId))) return forbidden('Forbidden: operador do sistema');

  const rl = await limitIpAndUser({
    scope: 'admin:credits',
    ip: getClientIp(request),
    userId: auth.userId,
    userMax: 60,
    ipMax: 120,
    windowSec: 60,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const parsed = await parseBodyLimited(request, Body, LIMITS.default);
  if (!parsed.ok) return parsed.response;

  try {
    const { balance } = await adjustCredits(
      { userId: auth.actorId ?? auth.userId },
      parsed.data,
    );
    return NextResponse.json({ ok: true, balance }, { status: 201, headers: NO_STORE });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'ajuste falhou';
    return apiError('conflict', message, 409);
  }
}
