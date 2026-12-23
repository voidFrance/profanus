/**
 * POST /api/internal/payments/reconcile — reconcilia pagamentos Pix pendentes
 * na AbacatePay (chamado periodicamente pelo profanus-worker via loopback HMAC).
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db/client';
import { AbacatePayNotConfiguredError } from '@/lib/abacatepay';
import { apiError, internalError } from '@/lib/api-error';
import { claimNonce, markNonceStatus, readSignedBody } from '@/lib/hmac';
import { LIMITS } from '@/lib/limits';
import { reconcilePendingAbacatePayments } from '@/lib/payments';
import { validationErrorResponse } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const ROUTE_KEY = '/api/internal/payments/reconcile';

const bodySchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
  maxAgeHours: z.number().int().min(1).max(720).optional(),
});

export async function POST(request: Request) {
  const signed = await readSignedBody(request, LIMITS.default);
  if (!signed.ok) return signed.response;

  let rawJson: unknown = {};
  if (signed.rawBody.trim().length > 0) {
    try {
      rawJson = JSON.parse(signed.rawBody);
    } catch {
      return validationErrorResponse([{ field: 'body', message: 'Invalid JSON' }], 400);
    }
  }

  const parsed = bodySchema.safeParse(rawJson);
  if (!parsed.success) {
    return validationErrorResponse(
      parsed.error.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message })),
      400,
    );
  }

  const claim = await db.transaction(async (tx) => {
    const outcome = await claimNonce(tx, signed.nonce, ROUTE_KEY, signed.rawBody);
    if (outcome === 'fresh') {
      await markNonceStatus(tx, signed.nonce, 200);
    }
    return outcome;
  });

  if (claim === 'conflict') {
    return apiError('conflict', 'Nonce reutilizado com payload diferente', 409);
  }
  if (claim === 'idempotent') {
    return NextResponse.json({ ok: true, idempotent: true }, { status: 200, headers: NO_STORE });
  }

  try {
    const result = await reconcilePendingAbacatePayments({
      limit: parsed.data.limit,
      maxAgeHours: parsed.data.maxAgeHours,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof AbacatePayNotConfiguredError) {
      return apiError('service_unavailable', 'Gateway de pagamento não configurado', 503);
    }
    return internalError();
  }
}
