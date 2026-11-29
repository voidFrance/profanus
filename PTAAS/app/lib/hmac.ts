import crypto from 'node:crypto';

export const HMAC_TS_HEADER = 'x-prof-ts';
export const HMAC_SIG_HEADER = 'x-prof-sig';
export const HMAC_WINDOW_SEC = 300;
const NONCE_TTL_SEC = HMAC_WINDOW_SEC * 2 + 1;

export type HmacFailureReason =
  | 'missing_secret'
  | 'invalid_timestamp'
  | 'expired'
  | 'invalid_signature'
  | 'replay';

export type HmacVerifyResult =
  | { ok: true }
  | { ok: false; reason: HmacFailureReason };

export interface HmacVerifyOptions {
  secret?: string | undefined;
  nowSec?: number | undefined;
  windowSec?: number | undefined;
  skipReplayCheck?: boolean | undefined;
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

function computeHmacDigest(body: string | Buffer, tsSec: number, secret: string): Buffer {
  const mac = crypto.createHmac('sha256', secret);
  mac.update(String(tsSec), 'utf8');
  mac.update('.', 'utf8');
  mac.update(body);
  return mac.digest();
}

/**
 * Signs a payload body and Unix-second timestamp with HMAC-SHA256 (hex).
 */
export function sign(body: string | Buffer, ts: number | string, secret?: string): string {
  const resolved = resolveSecret(secret);
  if (!resolved) {
    throw new Error('PROFANUS_HMAC_SECRET is not configured');
  }
  const tsSec = parseTimestampSec(ts);
  if (tsSec === null) {
    throw new RangeError('Invalid HMAC timestamp');
  }
  return computeHmacDigest(body, tsSec, resolved).toString('hex');
}

async function loadLimitFn(): Promise<typeof import('./ratelimit').limit> {
  try {
    const mod = await import('./ratelimit');
    return mod.limit;
  } catch {
    const mod = (await import(
      /* webpackIgnore: true */ `${'./ratelimit'}.ts`
    )) as typeof import('./ratelimit');
    return mod.limit;
  }
}

/**
 * Verifies an HMAC-SHA256 signature with timingSafeEqual, ±300s timestamp window,
 * and replay protection via rate_limits nonce store (rejects repeated ts).
 */
export async function verify(
  body: string | Buffer,
  ts: number | string,
  sig: string,
  options: HmacVerifyOptions = {},
): Promise<HmacVerifyResult> {
  const secret = resolveSecret(options.secret);
  if (!secret) {
    return { ok: false, reason: 'missing_secret' };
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

  const expectedDigest = computeHmacDigest(body, tsSec, secret);
  if (
    providedDigest.length !== expectedDigest.length ||
    !crypto.timingSafeEqual(providedDigest, expectedDigest)
  ) {
    return { ok: false, reason: 'invalid_signature' };
  }

  if (!options.skipReplayCheck) {
    const limitFn = await loadLimitFn();
    const nonceTtl = Math.max(NONCE_TTL_SEC, windowSec * 2 + 1);
    const nonceResult = await limitFn(
      `hmac:ts:${tsSec}`,
      1,
      nonceTtl,
      new Date(nowSec * 1000),
    );
    if (!nonceResult.ok) {
      return { ok: false, reason: 'replay' };
    }
  }

  return { ok: true };
}
