/**
 * POST /api/webhooks/abacatepay — receptor de webhooks da AbacatePay.
 *
 * Autenticação em dupla camada (docs.abacatepay.com):
 *   1. Header `X-Webhook-Secret` ou query string `?webhookSecret=<ABACATEPAY_WEBHOOK_SECRET>`
 *   2. Header `X-Webhook-Signature` = base64(HMAC-SHA256(rawBody, ABACATEPAY_PUBLIC_KEY))
 *
 * Idempotência: `credit_confirm_payment` bloqueia a linha de `credit_payments`
 * com FOR UPDATE e credita a carteira apenas na transição pending -> approved.
 */
import { NextResponse } from 'next/server';
import {
  isLikelyClientPublicKey,
  parseAbacateWebhookEvent,
  verifyAbacateWebhook,
} from '@/lib/abacatepay';
import { apiError, internalError } from '@/lib/api-error';
import {
  confirmAbacatePayment,
  failAbacatePayment,
  refundAbacatePayment,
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
  'checkout.refunded',
]);

function logWebhook(level: 'info' | 'warn' | 'error', event: string, fields: Record<string, unknown>) {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
  });
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_WEBHOOK_BYTES) {
    return apiError('payload_too_large', 'Payload acima do limite', 413);
  }

  let rawBuffer: Buffer;
  try {
    const ab = await request.arrayBuffer();
    if (ab.byteLength > MAX_WEBHOOK_BYTES) {
      return apiError('payload_too_large', 'Payload acima do limite', 413);
    }
    rawBuffer = Buffer.from(ab);
  } catch {
    return apiError('bad_request', 'Falha ao ler corpo da requisição', 400);
  }

  const url = new URL(request.url);
  const secretParam = url.searchParams.get('webhookSecret');
  const secretHeader = request.headers.get('x-webhook-secret');
  const signatureHeader = request.headers.get('x-webhook-signature');

  const verification = verifyAbacateWebhook({
    secretParam,
    secretHeader,
    signatureHeader,
    rawBody: rawBuffer,
  });

  if (!verification.ok) {
    logWebhook('warn', 'abacatepay.webhook.rejected', {
      status: verification.status,
      reason: verification.reason,
      hasQuerySecret: Boolean(secretParam?.trim()),
      hasHeaderSecret: Boolean(secretHeader?.trim()),
      hasSignature: Boolean(signatureHeader?.trim()),
      publicKeyLooksLikeClientPk: isLikelyClientPublicKey(process.env.ABACATEPAY_PUBLIC_KEY),
    });
    return apiError(
      verification.status === 503 ? 'service_unavailable' : 'unauthorized',
      verification.status === 503 ? 'Webhook não configurado' : 'Assinatura inválida',
      verification.status,
    );
  }

  const event = parseAbacateWebhookEvent(rawBuffer.toString('utf8'));
  if (!event) {
    logWebhook('warn', 'abacatepay.webhook.invalid_payload', {
      bytes: rawBuffer.byteLength,
    });
    return apiError('bad_request', 'Payload de webhook inválido', 400);
  }

  // Em produção, ignora eventos simulados de devMode sem creditar a carteira.
  if (process.env.NODE_ENV === 'production' && event.devMode) {
    logWebhook('info', 'abacatepay.webhook.ignored', {
      reason: 'dev_mode',
      webhookEvent: event.event,
      eventId: event.eventId,
      gatewayPaymentId: event.gatewayPaymentId,
    });
    return NextResponse.json({ ok: true, ignored: 'dev_mode' }, { status: 200, headers: NO_STORE });
  }

  if (!event.gatewayPaymentId) {
    logWebhook('warn', 'abacatepay.webhook.ignored', {
      reason: 'missing_payment_id',
      webhookEvent: event.event,
      eventId: event.eventId,
    });
    return NextResponse.json({ ok: true, ignored: 'missing_payment_id' }, { status: 200, headers: NO_STORE });
  }

  try {
    if (PAID_EVENTS.has(event.event)) {
      const result = await confirmAbacatePayment(
        event.gatewayPaymentId,
        { webhook: event.raw },
        event.amountCents,
      );
      if (result.outcome === 'amount_mismatch') {
        logWebhook('warn', 'abacatepay.webhook.amount_mismatch', {
          webhookEvent: event.event,
          eventId: event.eventId,
          gatewayPaymentId: event.gatewayPaymentId,
          expectedAmountCents: result.expectedAmountCents,
          receivedAmountCents: result.receivedAmountCents,
        });
        return apiError(
          'validation_failed',
          'Valor pago diverge da cobrança registrada',
          422,
        );
      }
      logWebhook('info', 'abacatepay.webhook.processed', {
        webhookEvent: event.event,
        eventId: event.eventId,
        gatewayPaymentId: event.gatewayPaymentId,
        outcome: result.outcome,
      });
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    if (FAILED_EVENTS.has(event.event)) {
      const result = await failAbacatePayment(event.gatewayPaymentId, 'failed', {
        webhook: event.raw,
      });
      logWebhook('info', 'abacatepay.webhook.processed', {
        webhookEvent: event.event,
        eventId: event.eventId,
        gatewayPaymentId: event.gatewayPaymentId,
        outcome: result.outcome,
      });
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    if (REFUNDED_EVENTS.has(event.event)) {
      const result = await refundAbacatePayment(event.gatewayPaymentId, {
        webhook: event.raw,
      });
      logWebhook('info', 'abacatepay.webhook.processed', {
        webhookEvent: event.event,
        eventId: event.eventId,
        gatewayPaymentId: event.gatewayPaymentId,
        outcome: result.outcome,
      });
      return NextResponse.json(
        { ok: true, outcome: result.outcome },
        { status: 200, headers: NO_STORE },
      );
    }

    logWebhook('info', 'abacatepay.webhook.ignored', {
      reason: 'unhandled_event',
      webhookEvent: event.event,
      eventId: event.eventId,
      gatewayPaymentId: event.gatewayPaymentId,
    });
    return NextResponse.json(
      { ok: true, ignored: event.event },
      { status: 200, headers: NO_STORE },
    );
  } catch (err) {
    logWebhook('error', 'abacatepay.webhook.error', {
      webhookEvent: event.event,
      eventId: event.eventId,
      gatewayPaymentId: event.gatewayPaymentId,
      error: err instanceof Error ? err.message : String(err),
    });
    return internalError();
  }
}
