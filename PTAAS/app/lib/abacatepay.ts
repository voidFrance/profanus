/**
 * Cliente HTTP e verificação de webhook da AbacatePay (API v2 — Pix transparente).
 *
 * Sem SDK externo: usa fetch nativo + node:crypto para manter a superfície mínima
 * e auditável.
 *
 * Variáveis de ambiente:
 *   - ABACATEPAY_API_KEY         — Bearer token da API (obrigatório para criar/consultar Pix)
 *   - ABACATEPAY_WEBHOOK_SECRET  — segredo na query string ?webhookSecret=...
 *   - ABACATEPAY_PUBLIC_KEY      — chave pública usada no HMAC-SHA256 de X-Webhook-Signature
 *   - ABACATEPAY_API_URL         — opcional (default: https://api.abacatepay.com)
 */
import crypto from 'node:crypto';

export const ABACATEPAY_GATEWAY = 'abacatepay';
const DEFAULT_API_URL = 'https://api.abacatepay.com';
const CREATE_TIMEOUT_MS = 15_000;
const CHECK_TIMEOUT_MS = 10_000;

export class AbacatePayNotConfiguredError extends Error {
  constructor(message = 'Gateway de pagamento não configurado') {
    super(message);
    this.name = 'AbacatePayNotConfiguredError';
  }
}

export class AbacatePayApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = 'AbacatePayApiError';
    this.status = status;
  }
}

export interface CreatePixChargeInput {
  amountCents: number;
  description: string;
  expiresInSeconds?: number;
  externalId: string;
  metadata?: Record<string, string>;
  /** Cupom já normalizado. A AbacatePay desconta no QR; o resgate conta no pagamento. */
  coupon?: string;
}

export interface PixChargeResult {
  id: string;
  amount: number;
  status: string;
  brCode: string;
  brCodeBase64: string;
  expiresAt: string | null;
  raw: Record<string, unknown>;
}

export interface PixCheckResult {
  status: string;
  expiresAt: string | null;
  amountCents: number | null;
  raw: Record<string, unknown>;
}

export interface AbacateWebhookEvent {
  eventId: string | null;
  event: string;
  gatewayPaymentId: string | null;
  status: string | null;
  amountCents: number | null;
  devMode: boolean;
  raw: Record<string, unknown>;
}

export interface WebhookVerifyInput {
  secretParam: string | null;
  signatureHeader: string | null;
  rawBody: Buffer | string;
  env?: {
    webhookSecret?: string;
    publicKey?: string;
    nodeEnv?: string;
  };
}

export type WebhookVerifyResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; reason: string };

function apiBaseUrl(): string {
  const configured = process.env.ABACATEPAY_API_URL?.trim();
  return (configured || DEFAULT_API_URL).replace(/\/+$/, '');
}

function apiKey(): string {
  const key = process.env.ABACATEPAY_API_KEY?.trim();
  if (!key) throw new AbacatePayNotConfiguredError();
  return key;
}

export function isAbacatePayConfigured(env?: {
  apiKey?: string;
  webhookSecret?: string;
  publicKey?: string;
  nodeEnv?: string;
}): boolean {
  const key = (env?.apiKey ?? process.env.ABACATEPAY_API_KEY)?.trim();
  if (!key) return false;

  const nodeEnv = env?.nodeEnv ?? process.env.NODE_ENV;
  if (nodeEnv === 'production') {
    const webhookSecret = (env?.webhookSecret ?? process.env.ABACATEPAY_WEBHOOK_SECRET)?.trim();
    const publicKey = (env?.publicKey ?? process.env.ABACATEPAY_PUBLIC_KEY)?.trim();
    return Boolean(webhookSecret) && Boolean(publicKey);
  }

  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function positiveInteger(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/** Código de cupom da loja. Vazio vira ausência. Formato inválido recusa na entrada. */
export function normalizeCoupon(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const code = raw.trim().toUpperCase();
  if (!code) return null;
  if (!/^[A-Z0-9][A-Z0-9_-]{0,31}$/.test(code)) {
    throw new AbacatePayApiError('Cupom inválido. Use letras, números, _ ou -.', 400);
  }
  return code;
}

function gatewayText(body: unknown): string {
  if (!isRecord(body)) return '';
  if (typeof body.error === 'string') return body.error;
  if (isRecord(body.error) && typeof body.error.message === 'string') return body.error.message;
  if (typeof body.message === 'string') return body.message;
  return '';
}

function couponRefusal(body: unknown): AbacatePayApiError | null {
  const message = gatewayText(body);
  if (/could not find coupon/i.test(message)) {
    return new AbacatePayApiError('Cupom não encontrado.', 400);
  }
  if (/coupon is not active/i.test(message)) {
    return new AbacatePayApiError('Este cupom está desativado.', 400);
  }
  if (/usage limit/i.test(message)) {
    return new AbacatePayApiError('Este cupom esgotou.', 400);
  }
  if (/price after coupon|cannot make a transparent charge free/i.test(message)) {
    return new AbacatePayApiError('Esse cupom não pode ser usado neste valor.', 400);
  }
  return null;
}

function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * A API v2 da AbacatePay rejeita caracteres especiais na `description` (ex.: `$`, `—`).
 * Normaliza travessões para `-` e remove caracteres fora do conjunto seguro.
 */
export function sanitizePixDescription(raw: string): string {
  return raw
    .replace(/[—–]/g, '-')
    .replace(/[^\p{L}\p{N}\s.,()/-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140);
}

/**
 * Cria cobrança Pix transparente via POST /v2/transparents/create.
 */
export async function createPixCharge(
  input: CreatePixChargeInput,
  fetchImpl: typeof fetch = fetch,
): Promise<PixChargeResult> {
  const key = apiKey();
  const url = `${apiBaseUrl()}/v2/transparents/create`;

  const payload = {
    method: 'PIX',
    data: {
      amount: input.amountCents,
      description: sanitizePixDescription(input.description),
      expiresIn: input.expiresInSeconds ?? 1800,
      externalId: input.externalId,
      ...(input.coupon ? { coupon: input.coupon } : {}),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    },
  };

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(CREATE_TIMEOUT_MS),
    });
  } catch {
    throw new AbacatePayApiError('Falha de comunicação com o gateway de pagamento', 502);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new AbacatePayApiError('Resposta inválida do gateway de pagamento', 502);
  }

  if (!res.ok || !isRecord(body)) {
    throw couponRefusal(body) ?? new AbacatePayApiError('O gateway recusou a criação da cobrança Pix', 502);
  }

  const data = isRecord(body.data) ? body.data : null;
  if (!data) {
    throw new AbacatePayApiError('Resposta incompleta do gateway de pagamento', 502);
  }

  const id = nonEmptyString(data.id);
  const brCode = nonEmptyString(data.brCode);
  const brCodeBase64 = nonEmptyString(data.brCodeBase64);
  const status = nonEmptyString(data.status) ?? 'PENDING';
  const amount = typeof data.amount === 'number' ? data.amount : input.amountCents;
  const expiresAt = nonEmptyString(data.expiresAt);

  if (!id || !brCode || !brCodeBase64) {
    throw new AbacatePayApiError('Gateway não retornou QR Code Pix válido', 502);
  }

  return {
    id,
    amount,
    status,
    brCode,
    brCodeBase64,
    expiresAt,
    raw: body,
  };
}

/**
 * Valor do Pix depois do cupom. A cotação não reserva o resgate.
 * `amountAfterDiscount` é o valor que o webhook devolve quando o Pix é pago.
 */
export async function quotePixCharge(
  amountCents: number,
  coupon: string,
  fetchImpl: typeof fetch = fetch,
): Promise<number> {
  const key = apiKey();
  const url = `${apiBaseUrl()}/v2/transparents/quote?amount=${amountCents}&coupon=${encodeURIComponent(coupon)}`;
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
  } catch {
    throw new AbacatePayApiError('Falha de comunicação com o gateway de pagamento', 502);
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new AbacatePayApiError('Resposta inválida do gateway de pagamento', 502);
  }
  if (!res.ok || !isRecord(body)) {
    throw couponRefusal(body) ?? new AbacatePayApiError('O gateway recusou o cupom', 502);
  }
  const data = isRecord(body.data) ? body.data : null;
  const rawAfter = data?.amountAfterDiscount;
  const after = typeof rawAfter === 'number' && Number.isInteger(rawAfter) ? rawAfter : null;
  if (after === null || !Number.isInteger(after)) {
    throw couponRefusal(body) ?? new AbacatePayApiError('O gateway recusou o cupom', 502);
  }
  if (after < 100) {
    throw couponRefusal(body) ?? new AbacatePayApiError('Esse cupom não pode ser usado neste valor.', 400);
  }
  if (after > amountCents) {
    throw new AbacatePayApiError('Valor com desconto inválido retornado pelo gateway.', 502);
  }
  return after;
}

/**
 * Consulta o status atual de uma cobrança Pix via GET /v2/transparents/check?id=...
 */
export async function checkPixCharge(
  gatewayPaymentId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PixCheckResult> {
  const key = apiKey();
  const url = `${apiBaseUrl()}/v2/transparents/check?id=${encodeURIComponent(gatewayPaymentId)}`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    });
  } catch {
    throw new AbacatePayApiError('Falha ao consultar status do Pix no gateway', 502);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new AbacatePayApiError('Resposta inválida ao consultar status do Pix', 502);
  }

  if (!res.ok || !isRecord(body) || !isRecord(body.data)) {
    throw new AbacatePayApiError('Não foi possível consultar o status do Pix', 502);
  }

  const status = nonEmptyString(body.data.status) ?? 'PENDING';
  const expiresAt = nonEmptyString(body.data.expiresAt);
  let amountCents = positiveInteger(body.data.amount);

  // A API v2 /v2/transparents/check devolve só { id, status, expiresAt } (sem `amount`).
  // Quando estiver PAID sem `amount`, buscamos o valor autoritativo em /v2/transparents/get.
  if (amountCents === null && status.toUpperCase() === 'PAID') {
    const getUrl = `${apiBaseUrl()}/v2/transparents/get?id=${encodeURIComponent(gatewayPaymentId)}`;
    try {
      const getRes = await fetchImpl(getUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      if (getRes.ok) {
        const getBody: unknown = await getRes.json().catch(() => null);
        if (isRecord(getBody) && isRecord(getBody.data)) {
          amountCents = positiveInteger(getBody.data.amount);
        }
      }
    } catch {
      // Falha transitória: mantém null (fail-closed) em vez de inventar valor.
    }
  }

  return { status, expiresAt, amountCents, raw: body };
}

/**
 * Valida a dupla camada de autenticação de webhook da AbacatePay:
 *   1. ?webhookSecret=... na URL (obrigatório)
 *   2. Header X-Webhook-Signature = base64(HMAC-SHA256(rawBody, ABACATEPAY_PUBLIC_KEY))
 *      (obrigatório em produção ou sempre que ABACATEPAY_PUBLIC_KEY estiver definida)
 */
export function verifyAbacateWebhook(input: WebhookVerifyInput): WebhookVerifyResult {
  const expectedSecret = (input.env?.webhookSecret ?? process.env.ABACATEPAY_WEBHOOK_SECRET)?.trim();
  const publicKey = (input.env?.publicKey ?? process.env.ABACATEPAY_PUBLIC_KEY)?.trim();
  const nodeEnv = input.env?.nodeEnv ?? process.env.NODE_ENV;

  if (!expectedSecret) {
    return { ok: false, status: 503, reason: 'webhook_secret_unconfigured' };
  }

  if (!input.secretParam || !timingSafeEqualString(input.secretParam, expectedSecret)) {
    return { ok: false, status: 401, reason: 'invalid_webhook_secret' };
  }

  if (nodeEnv === 'production' && !publicKey) {
    return { ok: false, status: 503, reason: 'webhook_public_key_unconfigured' };
  }

  if (publicKey) {
    const provided = input.signatureHeader?.trim();
    if (!provided) {
      return { ok: false, status: 401, reason: 'missing_signature' };
    }
    const rawBuffer = Buffer.isBuffer(input.rawBody)
      ? input.rawBody
      : Buffer.from(input.rawBody, 'utf8');
    const expectedSignature = crypto
      .createHmac('sha256', publicKey)
      .update(rawBuffer)
      .digest('base64');

    if (!timingSafeEqualString(provided, expectedSignature)) {
      return { ok: false, status: 401, reason: 'invalid_signature' };
    }
  }

  return { ok: true };
}

/**
 * Extrai os campos essenciais do payload do webhook (suporta formato v2
 * `data.transparent.id` e formatos v1 `data.pixQrCode.id` / `data.billing.id` / `data.id`).
 */
export function parseAbacateWebhookEvent(rawBody: string): AbacateWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }

  if (!isRecord(parsed)) return null;
  const event = nonEmptyString(parsed.event);
  if (!event) return null;

  const eventId = nonEmptyString(parsed.id);
  const devMode = parsed.devMode === true;
  const data = isRecord(parsed.data) ? parsed.data : null;

  let gatewayPaymentId: string | null = null;
  let status: string | null = null;
  let amountCents: number | null = null;

  if (data) {
    const nested =
      (isRecord(data.transparent) && data.transparent) ||
      (isRecord(data.pixQrCode) && data.pixQrCode) ||
      (isRecord(data.billing) && data.billing) ||
      data;

    gatewayPaymentId = nonEmptyString(nested.id) ?? nonEmptyString(data.id);
    status = nonEmptyString(nested.status) ?? nonEmptyString(data.status);
    amountCents = positiveInteger(nested.amount) ?? positiveInteger(data.amount);
  }

  return {
    eventId,
    event,
    gatewayPaymentId,
    status,
    amountCents,
    devMode,
    raw: parsed,
  };
}
