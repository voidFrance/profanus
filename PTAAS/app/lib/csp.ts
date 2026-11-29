export const NONCE_HEADER = 'x-nonce';
export const CSP_HEADER = 'Content-Security-Policy';

/**
 * Generates a per-request CSP nonce using crypto.randomUUID() encoded as base64.
 */
export function generateNonce(): string {
  const uuid = crypto.randomUUID();
  if (typeof btoa === 'function') {
    return btoa(uuid);
  }
  return Buffer.from(uuid, 'utf8').toString('base64');
}

/**
 * Builds the strict Content-Security-Policy header value for a given nonce.
 * Never includes 'unsafe-eval'.
 */
export function buildCspHeader(nonce: string): string {
  if (!nonce || /[\r\n;'"]/g.test(nonce)) {
    throw new Error('Invalid CSP nonce');
  }

  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}
