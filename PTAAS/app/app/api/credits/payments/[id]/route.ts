/**
 * GET /api/credits/payments/[id] — consulta o status de um pagamento Pix da org.
 * Enquanto estiver pendente, sincroniza com a AbacatePay e credita a carteira
 * de forma idempotente assim que constar PAID.
 */
import { NextResponse } from 'next/server';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { getPixPaymentStatus, PaymentNotFoundError } from '@/lib/payments';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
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
      ? await limitApiKey(auth.keyId, 'credits:payment_status', 120, 60)
      : await limitIpAndUser({
          scope: 'credits:payment_status',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 120,
          ipMax: 240,
          windowSec: 60,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return apiError('bad_request', 'Identificador de pagamento inválido', 400);
  }

  try {
    const status = await getPixPaymentStatus(auth.orgId, id);
    return NextResponse.json(status, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof PaymentNotFoundError) {
      return apiError('not_found', err.message, 404);
    }
    return internalError();
  }
}
