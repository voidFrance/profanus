/**
 * Token do portal do cliente (`/p/<token>`): link mágico, sem conta.
 *
 * Formato: `v1.<payload>.<sig>`, ambos base64url.
 *   payload = JSON `{ o: org_id, e: exp (s), i: iat (s) }`
 *   sig     = HMAC-SHA256(segredo, "portal.v1." + payload)
 *
 * - Validade: 30 dias por omissão (`exp`).
 * - Revogação por org: `orgs.portal_revoked_before`; token com `iat` <= esse instante cai.
 * - Segredo: `PROFANUS_PORTAL_SECRET`; sem ele, deriva-se de `PROFANUS_HMAC` por HKDF com
 *   rótulo próprio (separação de chaves: o mesmo segredo nunca assina duas coisas).
 * - O token é uma credencial: nunca vai para log (lib/security-log.ts redige `/p/<token>`).
 */
import crypto from 'node:crypto';

export const PORTAL_TOKEN_TTL_SEC = 30 * 24 * 60 * 60;
const VERSION = 'v1';
const MAX_TOKEN_LENGTH = 512;
const TOKEN_RE = /^v1\.([A-Za-z0-9_-]{1,400})\.([A-Za-z0-9_-]{43})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PortalTokenFailure =
  | 'missing_secret'
  | 'malformed'
  | 'invalid_signature'
  | 'expired'
  | 'revoked';

export interface PortalTokenClaims {
  orgId: string;
  /** Unix segundos. */
  exp: number;
  /** Unix segundos. */
  iat: number;
}

export type PortalTokenResult =
  | ({ ok: true } & PortalTokenClaims)
  | { ok: false; reason: PortalTokenFailure };

export interface PortalTokenOptions {
  secret?: string | undefined;
  nowSec?: number | undefined;
}

export interface IssuePortalTokenOptions extends PortalTokenOptions {
  ttlSec?: number | undefined;
}

export interface VerifyPortalTokenOptions extends PortalTokenOptions {
  /** Instante de revogação da org (null = nunca revogado). */
  revokedBefore?: ((orgId: string) => Promise<Date | null>) | undefined;
}

export function portalSecret(override?: string): Buffer | null {
  if (override !== undefined) return override.length > 0 ? Buffer.from(override, 'utf8') : null;
  const explicit = process.env.PROFANUS_PORTAL_SECRET ?? '';
  if (explicit.length > 0) return Buffer.from(explicit, 'utf8');
  const hmac = process.env.PROFANUS_HMAC ?? process.env.PROFANUS_HMAC_SECRET ?? '';
  if (hmac.length === 0) return null;
  return Buffer.from(
    crypto.hkdfSync('sha256', Buffer.from(hmac, 'utf8'), 'profanus', 'portal-token/v1', 32),
  );
}

function mac(secret: Buffer, payload: string): Buffer {
  return crypto.createHmac('sha256', secret).update(`portal.${VERSION}.`, 'utf8').update(payload, 'utf8').digest();
}

function nowSeconds(override: number | undefined): number {
  return override ?? Math.floor(Date.now() / 1000);
}

export function issuePortalToken(orgId: string, options: IssuePortalTokenOptions = {}): {
  token: string;
  expiresAt: Date;
} {
  if (!UUID_RE.test(orgId)) throw new Error('Invalid orgId');
  const secret = portalSecret(options.secret);
  if (!secret) throw new Error('PROFANUS_PORTAL_SECRET (ou PROFANUS_HMAC) não configurado');
  const iat = nowSeconds(options.nowSec);
  const exp = iat + (options.ttlSec ?? PORTAL_TOKEN_TTL_SEC);
  const payload = Buffer.from(JSON.stringify({ o: orgId.toLowerCase(), e: exp, i: iat }), 'utf8').toString(
    'base64url',
  );
  const sig = mac(secret, payload).toString('base64url');
  return { token: `${VERSION}.${payload}.${sig}`, expiresAt: new Date(exp * 1000) };
}

/** Verificação sem I/O: formato, assinatura (tempo constante) e expiração. */
export function verifyPortalTokenSignature(
  token: string,
  options: PortalTokenOptions = {},
): PortalTokenResult {
  const secret = portalSecret(options.secret);
  if (!secret) return { ok: false, reason: 'missing_secret' };
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH) {
    return { ok: false, reason: 'malformed' };
  }
  const match = TOKEN_RE.exec(token);
  if (!match?.[1] || !match[2]) return { ok: false, reason: 'malformed' };
  const payload = match[1];

  const provided = Buffer.from(match[2], 'base64url');
  const expected = mac(secret, payload);
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return { ok: false, reason: 'invalid_signature' };
  }

  let claims: unknown;
  try {
    claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (!claims || typeof claims !== 'object' || Array.isArray(claims)) {
    return { ok: false, reason: 'malformed' };
  }
  const { o, e, i } = claims as Record<string, unknown>;
  if (
    typeof o !== 'string' ||
    !UUID_RE.test(o) ||
    typeof e !== 'number' ||
    !Number.isSafeInteger(e) ||
    typeof i !== 'number' ||
    !Number.isSafeInteger(i)
  ) {
    return { ok: false, reason: 'malformed' };
  }

  if (nowSeconds(options.nowSec) >= e) return { ok: false, reason: 'expired' };
  return { ok: true, orgId: o, exp: e, iat: i };
}

/** Verificação completa: assinatura + expiração + revogação da org. */
export async function verifyPortalToken(
  token: string,
  options: VerifyPortalTokenOptions = {},
): Promise<PortalTokenResult> {
  const result = verifyPortalTokenSignature(token, options);
  if (!result.ok || !options.revokedBefore) return result;
  const revokedAt = await options.revokedBefore(result.orgId);
  if (revokedAt && result.iat <= Math.floor(revokedAt.getTime() / 1000)) {
    return { ok: false, reason: 'revoked' };
  }
  return result;
}
