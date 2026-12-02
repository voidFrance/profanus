import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import {
  ForbiddenError,
  requireRequestAuth,
  resolveClientIp,
  UnauthorizedError,
} from '@/lib/auth';
import { ConsentVersionError, recordConsents } from '@/lib/consent';
import { CsrfError, requireCsrf } from '@/lib/csrf';
import { bodyErrorResponse, LIMITS, readJson } from '@/lib/limits';
import { limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';

const consentSchema = z.object({
  acceptedTerms: z.string().max(32).optional(),
  acceptedPrivacy: z.string().max(32).optional(),
});

/**
 * Aceite da versão corrente por quem já tem conta (T8). Só sessão: aceite é ato
 * de pessoa, uma chave de API não aceita Termos.
 */
export async function POST(request: Request) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  let userId: string;
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request, { scope: 'write' });
    if (auth.via !== 'session') {
      return apiError('forbidden', 'O aceite dos Termos exige sessão de usuário', 403);
    }
    userId = auth.userId;
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const ip = resolveClientIp(request);
  const rl = await limitIpAndUser({
    scope: 'consents',
    ip,
    userId,
    userMax: 20,
    ipMax: 60,
    windowSec: 3600,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  let body: unknown;
  try {
    body = await readJson(request, LIMITS.auth);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return res;
    throw err;
  }
  const parsed = consentSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('validation_failed', 'Validation failed', 400, {
      issues: z.flattenError(parsed.error).fieldErrors,
    });
  }

  const versions = { terms: parsed.data.acceptedTerms, privacy: parsed.data.acceptedPrivacy };
  const ua = request.headers.get('user-agent') ?? null;
  try {
    await withTenant(orgId, async (tx) => {
      await recordConsents(tx, { userId, orgId, ip, ua, versions });
      await append(
        { orgId, actorId: userId, action: 'consent.accepted', payload: { versions } },
        tx,
      );
    });
  } catch (err) {
    if (err instanceof ConsentVersionError) {
      return apiError('validation_failed', err.message, 422, {
        field: err.field,
        expected: err.expected,
      });
    }
    return internalError();
  }

  return NextResponse.json(
    { accepted: versions },
    { status: 201, headers: { 'Cache-Control': 'no-store' } },
  );
}
