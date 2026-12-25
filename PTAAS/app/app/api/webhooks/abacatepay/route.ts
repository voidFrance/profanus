/**
 * POST /api/webhooks/abacatepay — receptor de webhooks da AbacatePay.
 *
 * Autenticação em dupla camada (docs.abacatepay.com):
 *   1. Query string `?webhookSecret=<ABACATEPAY_WEBHOOK_SECRET>`
 *   2. Header `X-Webhook-Signature` = base64(HMAC-SHA256(rawBody, ABACATEPAY_PUBLIC_KEY))
 *
 * Idempotência: `credit_confirm_payment` bloqueia a linha de `credit_payments`
 * com FOR UPDATE e credita a carteira apenas na transição pending -> approved.
 */
import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  checkPixCharge,
  isAbacatePayConfigured,
  parseAbacateWebhookEvent,
  verifyAbacateWebhook,
} from '@/lib/abacatepay';
import { apiError, internalError } from '@/lib/api-error';
import {
  claimAbacateWebhookEvent,
  confirmAbacatePayment,
  failAbacatePayment,
  markAbacateWebhookEventStatus,
  refundAbacatePayment,
  releaseAbacateWebhookEvent,
} from '@/lib/payments';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const MAX_WEBHOOK_BYTES = 64 * 1024;

const PAID_EVENTS = new Set([
  'transparent.completed',
  'billing.paid',
  'checkout.completed',
]);

const FAILED_EVENTS = new Set([
  'transparent.expired',
  'transparent.cancelled',
  'billing.expired',
  'billing.cancelled',
]);

const REFUNDED_EVENTS = new Set([
  'transparent.refunded',
  'billing.refunded',
]);

async function readLimitedBuffer(request: Request, maxBytes: number): Promise<Buffer | 'too_large'> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) {
    return 'too_large';
  }
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return 'too_large';
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock?.();
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)), total);
}

export async function POST(request: Request) {
  let rawBuffer: Buffer;
  try {
    const read = await readLimitedBuffer(request, MAX_WEBHOOK_BYTES);
    if (read === 'too_large') {
      return apiError('payload_too_large', 'Payload acima do limite', 413);
    }
    rawBuffer = read;
  } catch {
    return apiError('bad_request', 'Falha ao ler corpo da requisição', 400);
  }

  const url = new URL(request.url);
  const verification = verifyAbacateWebhook({
    secretParam: url.searchParams.get('webhookSecret'),
    signatureHeader: request.headers.get('x-webhook-signature'),
    rawBody: rawBuffer,
  });

  if (!verification.ok) {
    return apiError(
      verification.status === 503 ? 'service_unavailable' : 'unauthorized',
      verification.status === 503 ? 'Webhook não configurado' : 'Assinatura inválida',
      verification.status,
    );
  }

  const event = parseAbacateWebhookEvent(rawBuffer.toString('utf8'));
  if (!event) {
    return apiError('bad_request', 'Payload de webhook inválido', 400);
  }

  // Em produção, ignora eventos simulados de devMode sem creditar a carteira.
  if (process.env.NODE_ENV === 'production' && event.devMode) {
    return NextResponse.json({ ok: true, ignored: 'dev_mode' }, { status: 200, headers: NO_STORE });
  }

  if (!event.gatewayPaymentId) {
    return NextResponse.json({ ok: true, ignored: 'missing_payment_id' }, { status: 200, headers: NO_STORE });
  }

  let claimedEventKey: string | null = null;
  try {
    const dedupId =
      event.eventId ??
      `body:${crypto.createHash('sha256').update(rawBuffer).digest('hex')}`;
    const claim = await claimAbacateWebhookEvent(dedupId, rawBuffer);
    if (claim.status === 'conflict') {
      return apiError(
        'conflict',
        'Evento de webhook já recebido com corpo divergente',
        409,
      );
    }
    if (claim.status === 'in_progress') {
      return apiError('conflict', 'Evento de webhook em processamento', 409);
    }
    if (claim.status === 'duplicate') {
      if (claim.recordedStatus === 422) {
        return apiError(
          'validation_failed',
          'Valor pago diverge da cobrança registrada',
          422,
        );
      }
      return NextResponse.json(
        { ok: true, idempotent: true, outcome: 'duplicate_event' },
        { status: 200, headers: NO_STORE },
      );
    }
    claimedEventKey = claim.key;

    if (PAID_EVENTS.has(event.event)) {
      let expectedAmountCents = event.amountCents;
      let rawMeta: Record<string, unknown> = { webhook: event.raw };

      if (expectedAmountCents === null) {
        if (!isAbacatePayConfigured()) {
          if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 422);
          return apiError(
            'validation_failed',
            'Valor pago ausente no webhook e gateway indisponível para confirmação',
            422,
          );
        }
        let checked;
        try {
          checked = await checkPixCharge(event.gatewayPaymentId);
        } catch {
          if (claimedEventKey) await releaseAbacateWebhookEvent(claimedEventKey);
          return apiError('bad_gateway', 'Falha ao confirmar valor pago no gateway', 502);
        }
        rawMeta = { webhook: event.raw, check: checked.raw };
        if (checked.status.toUpperCase() !== 'PAID' || checked.amountCents === null) {
          if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 422);
          return apiError(
            'validation_failed',
            'Não foi possível confirmar o valor pago da cobrança',
            422,
          );
        }
        expectedAmountCents = checked.amountCents;
      }

      const result = await confirmAbacatePayment(
        event.gatewayPaymentId,
        rawMeta,
        expectedAmountCents,
      );
      if (result.outcome === 'amount_mismatch') {
        if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 422);
        return apiError(
          'validation_failed',
          'Valor pago diverge da cobrança registrada',
          422,
        );
      }
      if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 200);
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    if (FAILED_EVENTS.has(event.event)) {
      const result = await failAbacatePayment(event.gatewayPaymentId, 'failed', {
        webhook: event.raw,
      });
      if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 200);
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    if (REFUNDED_EVENTS.has(event.event)) {
      const result = await refundAbacatePayment(event.gatewayPaymentId, {
        webhook: event.raw,
      });
      if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 200);
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    if (claimedEventKey) await markAbacateWebhookEventStatus(claimedEventKey, 200);
    return NextResponse.json(
      { ok: true, ignored: event.event },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    if (claimedEventKey) {
      await releaseAbacateWebhookEvent(claimedEventKey).catch(() => {});
    }
    return internalError();
  }
}
