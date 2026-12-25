/**
 * GET /api/credits/quote?packageCode=...&coupon=... — cota um cupom na AbacatePay
 * para um pacote ativo de `credit_packages` sem criar cobrança Pix.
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
import { PackageNotFoundError, quotePixCheckout } from '@/lib/payments';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const QuoteQuery = z.object({
  packageCode: z.string().trim().min(1).max(64),
  coupon: z.string().trim().min(1).max(32),
});

export async function GET(request: Request) {
  let auth: RequestAuth | Response;
  try {
    auth = await requireRequestAuth(request, { scope: 'read' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
  if (auth instanceof Response) return auth;

  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'credits:quote', 30, 60)
      : await limitIpAndUser({
          scope: 'credits:quote',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 30,
          ipMax: 60,
          windowSec: 60,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const { searchParams } = new URL(request.url);
  const parsed = QuoteQuery.safeParse({
    packageCode: searchParams.get('packageCode') ?? '',
    coupon: searchParams.get('coupon') ?? '',
  });
  if (!parsed.success) {
    return apiError('bad_request', 'Informe pacote e cupom válidos.', 400);
  }

  try {
    const quote = await quotePixCheckout(
      auth.orgId,
      parsed.data.packageCode,
      parsed.data.coupon,
    );
    return NextResponse.json(quote, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof PackageNotFoundError) {
      return apiError('not_found', err.message, 404);
    }
    if (err instanceof AbacatePayNotConfiguredError) {
      return apiError('service_unavailable', 'Pagamento via Pix temporariamente indisponível', 503);
    }
    if (err instanceof AbacatePayApiError) {
      return err.status === 400
        ? apiError('bad_request', err.message, 400)
        : apiError('bad_gateway', err.message, 502);
    }
    return internalError();
  }
}
