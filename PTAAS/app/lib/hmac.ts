import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';
import { apiError } from './api-error.ts';
import { bodyErrorResponse, readText } from './limits.ts';
import { validationErrorResponse } from './validate.ts';

export const HMAC_TS_HEADER = 'x-prof-ts';
export const HMAC_NONCE_HEADER = 'x-prof-nonce';
export const HMAC_SIG_HEADER = 'x-prof-sig';
export const HMAC_WINDOW_SEC = 300;

export type HmacFailureReason =
  | 'missing_secret'
  | 'missing_nonce'
  | 'invalid_nonce'
  | 'invalid_timestamp'
  | 'expired'
  | 'invalid_signature';

export type HmacVerifyResult =
  | { ok: true }
  | { ok: false; reason: HmacFailureReason };

export interface HmacVerifyOptions {
  secret?: string | undefined;
  nowSec?: number | undefined;
  windowSec?: number | undefined;
}

function resolveSecret(override?: string): string | null {
  const secret =
    override ??
    process.env.PROFANUS_HMAC ??
    process.env.PROFANUS_HMAC_SECRET ??
    '';
  return secret.length > 0 ? secret : null;
}

function parseTimestampSec(ts: number | string): number | null {
  if (typeof ts === 'number') {
    if (!Number.isInteger(ts) || ts < 0) return null;
    return ts;
  }
  const trimmed = ts.trim();
  if (!/^\d{1,12}$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

function normalizeHexDigest(sig: string): Buffer | null {
  const trimmed = sig.trim();
  const match = /^(?:sha256=)?([0-9a-fA-F]{64})$/.exec(trimmed);
  if (!match?.[1]) return null;
  return Buffer.from(match[1], 'hex');
}

const NONCE_RE = /^[0-9a-zA-Z._:-]{8,128}$/;

function computeHmacDigest(
  body: string | Buffer,
  tsSec: number,
  nonce: string,
  secret: string,
): Buffer {
  const mac = crypto.createHmac('sha256', secret);
  mac.update(String(tsSec), 'utf8');
  mac.update('.', 'utf8');
  mac.update(nonce, 'utf8');
  mac.update('.', 'utf8');
  mac.update(body);
  return mac.digest();
}

/**
 * Signs `ts.nonce.body` with HMAC-SHA256 (hex).
 */
export function sign(
  body: string | Buffer,
  ts: number | string,
  nonce: string,
  secret?: string,
): string {
  const resolved = resolveSecret(secret);
  if (!resolved) {
    throw new Error('PROFANUS_HMAC_SECRET is not configured');
  }
  const tsSec = parseTimestampSec(ts);
  if (tsSec === null) {
    throw new RangeError('Invalid HMAC timestamp');
  }
  if (!NONCE_RE.test(nonce)) {
    throw new RangeError('Invalid HMAC nonce');
  }
  return computeHmacDigest(body, tsSec, nonce, resolved).toString('hex');
}

/**
 * Verifies the signature (timingSafeEqual) and the ±300s timestamp window. Does NOT
 * touch the database: replay protection is `claimNonce`, run in the same transaction
 * as the effect of the request.
 */
export async function verify(
  body: string | Buffer,
  ts: number | string,
  nonce: string,
  sig: string,
  options: HmacVerifyOptions = {},
): Promise<HmacVerifyResult> {
  const secret = resolveSecret(options.secret);
  if (!secret) {
    return { ok: false, reason: 'missing_secret' };
  }
  if (nonce.length === 0) {
    return { ok: false, reason: 'missing_nonce' };
  }
  if (!NONCE_RE.test(nonce)) {
    return { ok: false, reason: 'invalid_nonce' };
  }
  const tsSec = parseTimestampSec(ts);
  if (tsSec === null) {
    return { ok: false, reason: 'invalid_timestamp' };
  }
  const windowSec = options.windowSec ?? HMAC_WINDOW_SEC;
  const nowSec = options.nowSec ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsSec) > windowSec) {
    return { ok: false, reason: 'expired' };
  }
  const providedDigest = normalizeHexDigest(sig);
  if (!providedDigest) {
    return { ok: false, reason: 'invalid_signature' };
  }
  const expectedDigest = computeHmacDigest(body, tsSec, nonce, secret);
  if (
    providedDigest.length !== expectedDigest.length ||
    !crypto.timingSafeEqual(providedDigest, expectedDigest)
  ) {
    return { ok: false, reason: 'invalid_signature' };
  }
  return { ok: true };
}

export function bodySha256(body: string | Buffer): string {
  return crypto.createHash('sha256').update(body).digest('hex');
}

export type NonceClaim = 'fresh' | 'idempotent' | 'conflict';
export type DeliveryNonceClaim = NonceClaim | 'in_progress';

/**
 * Records the nonce in `hmac_nonces` inside the caller's transaction (the same one that
 * applies the effect). `fresh`: first time, proceed. `idempotent`: same nonce and same
 * body already committed, answer 200 without reprocessing. `conflict`: same nonce with
 * a different body, answer 409. A concurrent claim of the same nonce waits on the
 * unique index until the first transaction ends, so it resolves to idempotent/conflict.
 */
export async function claimNonce(
  tx: DbTransaction,
  nonce: string,
  route: string,
  body: string | Buffer,
): Promise<NonceClaim> {
  const digest = bodySha256(body);
  const inserted = await tx.execute(sql`
    INSERT INTO hmac_nonces (nonce, route, body_sha256)
    VALUES (${nonce}, ${route}, ${digest})
    ON CONFLICT (nonce) DO NOTHING
    RETURNING nonce
  `);
  if (inserted.rows.length > 0) return 'fresh';
  const existing = await tx.execute(sql`
    SELECT body_sha256 FROM hmac_nonces WHERE nonce = ${nonce} AND route = ${route}
  `);
  const row = existing.rows[0] as { body_sha256: string } | undefined;
  return row?.body_sha256 === digest ? 'idempotent' : 'conflict';
}

/**
 * Nonce com estado para operações que não podem virar "sucesso" sem efeito
 * (entrega de relatório). `claimNonce` comum trata qualquer linha como replay;
 * aqui: 200 = concluído (idempotente), 500 = falhou (pode repetir), NULL =
 * em andamento (só repete depois de 10 min, para recuperar de crash).
 */
export async function claimDeliveryNonce(
  tx: DbTransaction,
  nonce: string,
  route: string,
  body: string | Buffer,
): Promise<DeliveryNonceClaim> {
  const digest = bodySha256(body);
  const inserted = await tx.execute(sql`
    INSERT INTO hmac_nonces (nonce, route, body_sha256, status)
    VALUES (${nonce}, ${route}, ${digest}, NULL)
    ON CONFLICT (nonce) DO NOTHING
    RETURNING nonce
  `);
  if (inserted.rows.length > 0) return 'fresh';

  const existing = await tx.execute(sql`
    SELECT body_sha256,
           status,
           EXTRACT(EPOCH FROM (now() - created_at))::int AS age_sec
      FROM hmac_nonces
     WHERE nonce = ${nonce} AND route = ${route}
     FOR UPDATE
  `);
  const row = existing.rows[0] as
    | { body_sha256: string; status: number | null; age_sec: number }
    | undefined;
  if (!row || row.body_sha256 !== digest) return 'conflict';
  if (row.status === 200) return 'idempotent';
  if (row.status === null && row.age_sec < 600) return 'in_progress';

  // Falha explícita (500) ou pendência velha (crash): libera nova tentativa.
  await tx.execute(sql`
    UPDATE hmac_nonces
       SET status = NULL, created_at = now()
     WHERE nonce = ${nonce} AND route = ${route}
  `);
  return 'fresh';
}

export async function markNonceStatus(
  tx: DbTransaction,
  nonce: string,
  status: number,
): Promise<void> {
  await tx.execute(sql`UPDATE hmac_nonces SET status = ${status} WHERE nonce = ${nonce}`);
}

/**
 * Marca o resultado de uma tentativa de entrega sem rebaixar um terminal (200/500)
 * de outra tentativa. Só transita a partir de pendente (status IS NULL).
 */
export async function markDeliveryNonceStatus(
  tx: DbTransaction,
  nonce: string,
  status: number,
): Promise<void> {
  await tx.execute(sql`
    UPDATE hmac_nonces SET status = ${status}
     WHERE nonce = ${nonce} AND status IS NULL
  `);
}

export type SignedBody =
  | { ok: true; rawBody: string; nonce: string }
  | { ok: false; response: Response };

/**
 * Lê o corpo (com cap) e confere ts/nonce/assinatura de um pedido interno. Sem nonce
 * => 401 missing_nonce. O nonce só é gravado depois, na transação do efeito (claimNonce).
 */
export async function readSignedBody(request: Request, maxBytes: number): Promise<SignedBody> {
  let rawBody: string;
  try {
    rawBody = await readText(request, maxBytes);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return { ok: false, response: res };
    return {
      ok: false,
      response: validationErrorResponse([{ field: 'body', message: 'Invalid request body' }], 400),
    };
  }
  const ts = request.headers.get(HMAC_TS_HEADER) ?? '';
  const sig = request.headers.get(HMAC_SIG_HEADER) ?? '';
  const nonce = request.headers.get(HMAC_NONCE_HEADER) ?? '';
  if (!ts || !sig) {
    return { ok: false, response: apiError('unauthorized', 'Missing HMAC headers', 401) };
  }
  const result = await verify(rawBody, ts, nonce, sig);
  if (!result.ok) {
    return {
      ok: false,
      response: apiError(
        'unauthorized',
        result.reason === 'missing_nonce' ? 'Missing HMAC nonce' : 'Invalid HMAC signature',
        401,
        { reason: result.reason },
      ),
    };
  }
  return { ok: true, rawBody, nonce };
}
