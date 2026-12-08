import crypto from 'node:crypto';

export const CSRF_COOKIE_NAME = '__Host-csrf';
export const CSRF_HEADER_NAME = 'x-csrf-token';

export class CsrfError extends Error {
  readonly status = 403;

  constructor(message = 'Forbidden: CSRF check failed') {
    super(message);
    this.name = 'CsrfError';
  }
}

export function generateCsrfToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function isValidHostHeader(host: string): boolean {
  return (
    /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(host) ||
    /^\[[0-9a-fA-F:]+\](?::\d{1,5})?$/.test(host)
  );
}

function resolveExpectedOrigin(req: Request): string {
  const url = new URL(req.url);
  const forwardedProto = req.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  const proto =
    forwardedProto === 'http' || forwardedProto === 'https'
      ? `${forwardedProto}:`
      : url.protocol;

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const rawHost = forwardedHost || req.headers.get('host')?.trim();

  if (rawHost) {
    if (!isValidHostHeader(rawHost)) {
      throw new CsrfError('Malformed host header');
    }
    return new URL(`${proto}//${rawHost}`).origin;
  }

  return url.origin;
}

function readCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/**
 * Verifies same-origin for state-changing requests using Origin or Sec-Fetch-Site.
 * Throws CsrfError (403) when cross-origin or unverifiable.
 */
export function assertSameOrigin(req: Request): void {
  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite !== undefined && secFetchSite !== 'same-origin') {
    throw new CsrfError('Cross-site request blocked');
  }

  const originHeader = req.headers.get('origin');
  if (originHeader !== null) {
    const trimmed = originHeader.trim();
    if (!trimmed || trimmed === 'null') {
      throw new CsrfError('Null origin blocked');
    }
    let parsedOrigin: string;
    try {
      parsedOrigin = new URL(trimmed).origin;
    } catch {
      throw new CsrfError('Invalid origin header');
    }

    const expectedOrigin = resolveExpectedOrigin(req);
    if (parsedOrigin !== expectedOrigin) {
      throw new CsrfError('Cross-origin request blocked');
    }
    return;
  }

  if (secFetchSite === 'same-origin') {
    return;
  }

  throw new CsrfError('Missing Origin or Sec-Fetch-Site header');
}

/**
 * Verifies double-submit CSRF token for requests without Origin.
 * Compares the cookie value against the x-csrf-token header in constant time.
 */
export function doubleSubmit(req: Request, cookie?: string): void {
  const cookieToken =
    cookie !== undefined
      ? cookie
      : readCookieValue(req.headers.get('cookie'), CSRF_COOKIE_NAME);
  const headerToken = req.headers.get(CSRF_HEADER_NAME)?.trim();

  if (!cookieToken || !headerToken) {
    throw new CsrfError('Missing CSRF token');
  }

  const cookieBuf = Buffer.from(cookieToken, 'utf8');
  const headerBuf = Buffer.from(headerToken, 'utf8');
  if (
    cookieBuf.length === 0 ||
    cookieBuf.length !== headerBuf.length ||
    !crypto.timingSafeEqual(cookieBuf, headerBuf)
  ) {
    throw new CsrfError('CSRF token mismatch');
  }
}

/**
 * Enforces CSRF protection for write endpoints:
 * - If Origin or Sec-Fetch-Site is present, requires same-origin.
 * - Otherwise requires valid double-submit cookie + header.
 */
export function requireCsrf(req: Request, cookie?: string): void {
  if (req.headers.has('origin') || req.headers.has('sec-fetch-site')) {
    assertSameOrigin(req);
    return;
  }
  doubleSubmit(req, cookie);
}

/**
 * CSRF para rotas que aceitam sessão por cookie OU chave de API.
 * Pedidos com `Authorization: Bearer` não usam credenciais ambientais (o browser não os
 * anexa sozinho), por isso não há superfície CSRF; tudo o resto passa pela verificação normal.
 */
export function requireCsrfForRequest(req: Request, cookie?: string): void {
  const bearer = req.headers.get('authorization')?.trim().toLowerCase().startsWith('bearer ');
  // Um `Authorization: Bearer` qualquer não desliga o CSRF enquanto a sessão por cookie
  // viajar no pedido: senão bastava inventar um token para saltar a verificação com a
  // sessão do browser (E2E-04/E2E-07). Sem cookie ambiental, o Bearer é credencial
  // explícita e não há superfície CSRF.
  const hasSessionCookie = (req.headers.get('cookie') ?? '').includes('__Host-sess=');
  if (bearer && !hasSessionCookie) {
    return;
  }
  requireCsrf(req, cookie);
}

/**
 * Opções do cookie double-submit. **Não** é HttpOnly: o cliente lê o valor e
 * repete-o no header x-csrf-token; é o outro lado da comparação. Sem esta
 * emissão, o fallback double-submit nunca funciona e toda mutação passa a
 * depender só da checagem de Origin.
 */
export function buildCsrfCookieOptions(): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
} {
  return { httpOnly: false, secure: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 7 };
}
