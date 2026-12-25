/**
 * POST /api/credits/checkout — cria cobrança Pix transparente na AbacatePay
 * para um pacote ativo de `credit_packages` e devolve QR Code + Copia e Cola.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  AbacatePayApiError,
  AbacatePayNotConfiguredError,
} from '@/lib/abacatepay';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { LIMITS } from '@/lib/limits';
import {
  CUSTOM_CREDIT_MAX,
  CUSTOM_CREDIT_MIN,
  InvalidCustomCreditsError,
  PackageNotFoundError,
  createCustomPixCheckout,
  createPixCheckout,
} from '@/lib/payments';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const CheckoutBody = z
  .object({
    packageCode: z.string().trim().min(1).max(64).optional(),
    customCredits: z
      .number()
      .int()
      .min(CUSTOM_CREDIT_MIN)
      .max(CUSTOM_CREDIT_MAX)
      .optional(),
  })
  .refine(
    (data) =>
      (data.packageCode !== undefined) !== (data.customCredits !== undefined),
    {
      message: 'Informe packageCode ou customCredits (apenas um deles)',
    },
  );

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

  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'credits:checkout', 15, 60)
      : await limitIpAndUser({
          scope: 'credits:checkout',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 15,
          ipMax: 30,
          windowSec: 60,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const parsed = await parseBodyLimited(request, CheckoutBody, LIMITS.default);
  if (!parsed.ok) return parsed.response;

  try {
    const checkout =
      parsed.data.customCredits !== undefined
        ? await createCustomPixCheckout(
            auth.orgId,
            auth.actorId,
            parsed.data.customCredits,
          )
        : await createPixCheckout(
            auth.orgId,
            auth.actorId,
            parsed.data.packageCode!,
          );
    return NextResponse.json(checkout, { status: 201, headers: NO_STORE });
  } catch (err) {
    if (err instanceof InvalidCustomCreditsError) {
      return apiError('validation_failed', err.message, 400);
    }
    if (err instanceof PackageNotFoundError) {
      return apiError('not_found', err.message, 404);
    }
    if (err instanceof AbacatePayNotConfiguredError) {
      return apiError('service_unavailable', 'Pagamento via Pix temporariamente indisponível', 503);
    }
    if (err instanceof AbacatePayApiError) {
      return apiError('bad_gateway', err.message, 502);
    }
    return internalError();
  }
}
