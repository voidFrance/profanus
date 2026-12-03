import { type NextRequest, NextResponse } from 'next/server';
import { buildCspHeader, CSP_HEADER, generateNonce, NONCE_HEADER } from './lib/csp';
import { classOf, clientIp, take, type RlClass } from './lib/edge-limit';
import { gate, headerBag, markHostile } from './lib/bots';
import { secLog } from './lib/security-log';
import { isConsolePath, SESSION_COOKIE_NAME } from './lib/session-cookie';

/**
 * Erro de primeira linha. Em /api/* segue o contrato `{code,message}`; nas páginas
 * mantém texto simples (é o browser que mostra, não um cliente de API).
 */
function gateError(
  pathname: string,
  status: number,
  code: string,
  message: string,
  headers: Record<string, string> = {},
): NextResponse {
  const base = { 'Cache-Control': 'no-store', ...headers };
  if (pathname.startsWith('/api/')) {
    return NextResponse.json({ code, message }, { status, headers: base });
  }
  return new NextResponse(message, { status, headers: base });
}

/**
 * `/p/<token>` é um link mágico (credencial na URL): não pode vazar por Referer, cache
 * partilhado nem indexação. O log já o redige (lib/security-log.ts).
 */
const CREDENTIAL_PATH_HEADERS = {
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

function isCredentialPath(pathname: string): boolean {
  return pathname === '/p' || pathname.startsWith('/p/');
}

function withCredentialHeaders(response: NextResponse, pathname: string): NextResponse {
  if (isCredentialPath(pathname)) {
    for (const [name, value] of Object.entries(CREDENTIAL_PATH_HEADERS)) {
      response.headers.set(name, value);
    }
  }
  return response;
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Sanidade do pedido: Host obrigatorio e de tamanho razoavel, URL nao gigante.
  // Host: o cabecalho quando existe; senao o da URL (um proxy pode remove-lo).
  const host = request.headers.get('host') || request.nextUrl.host || '';
  if (!host || host.length > 253) {
    secLog({ ev: 'bad_host', ip: clientIp(request), status: 400 });
    return gateError(pathname, 400, 'bad_request', 'Bad Host');
  }
  // Allowlist de Host: sem proxy, o Host e escolhido pelo cliente (Host header injection).
  const allowedHosts = (process.env.PROFANUS_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (allowedHosts.length > 0) {
    const hostname = (host.split(':')[0] ?? '').toLowerCase();
    if (!allowedHosts.includes(hostname)) {
      secLog({ ev: 'misdirected_host', ip: clientIp(request), status: 421, reason: hostname });
      return gateError(pathname, 421, 'bad_request', 'Misdirected Request');
    }
  }

  if (request.nextUrl.href.length > 8192) {
    secLog({ ev: 'uri_too_long', ip: clientIp(request), status: 414 });
    return gateError(pathname, 414, 'bad_request', 'URI too long');
  }

  const ip = clientIp(request);
  const decision = gate({
    pathname,
    method: request.method,
    ip,
    ua: request.headers.get('user-agent') ?? '',
    headers: headerBag(request.headers),
  });

  // Honeypot: ninguem legitimo la chega. Marca o IP como hostil por 1 h.
  if (decision.action === 'trap') {
    markHostile(ip);
    secLog({ ev: 'trap', ip, route: pathname, status: 200 });
    return new NextResponse('ok', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Trap': '1' },
    });
  }

  // Bot declarado a pedir API de conta sem cookie de sessao: 401 antes de tocar na BD.
  if (decision.action === 'deny') {
    secLog({ ev: 'bot_deny', ip, route: pathname, status: decision.status, reason: decision.reason, tier: 'bot' });
    return gateError(pathname, decision.status, 'unauthorized', 'Unauthorized', {
      'X-Bot-Deny': decision.reason,
    });
  }

  // O runtime de dev do Next usa /_next/* para HMR: nao passa pelo limite.
  if (!pathname.startsWith('/_next/')) {
    const base: RlClass = classOf(pathname, request.method);
    const cfg: RlClass = { max: Math.min(base.max, decision.limit.max), windowSec: base.windowSec };
    const tier = decision.classification.verdict + (decision.limit.max === 6 ? '+hostile' : '');
    const rl = take(`${cfg.max}:${tier}:${ip}`, cfg);
    if (!rl.ok) {
      secLog({ ev: 'rate_limit', ip, route: pathname, status: 429, tier });
      return gateError(pathname, 429, 'rate_limited', 'Too many requests', {
        'Retry-After': String(rl.resetIn),
        'X-RateLimit-Limit': String(cfg.max),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Tier': tier,
      });
    }
    // Portão de borda do console: só presença do cookie, sem BD. Vale para documento,
    // RSC (`RSC: 1`) e prefetch — sem isto o Next responde 200 text/x-component com o
    // redirect embutido no payload. A validação real continua em app/(app)/layout.tsx.
    if (isConsolePath(pathname) && !request.cookies.get(SESSION_COOKIE_NAME)?.value) {
      const res = NextResponse.redirect(new URL('/login', request.url), 307);
      res.headers.set('Cache-Control', 'no-store');
      return res;
    }
    const nonce = generateNonce();
    const baseCsp = buildCspHeader(nonce);
    // O React Refresh do dev precisa de eval(); em producao a CSP fica estrita.
    const csp =
      process.env.NODE_ENV === 'development'
        ? baseCsp.replace("'strict-dynamic'", "'strict-dynamic' 'unsafe-eval'")
        : baseCsp;

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set(NONCE_HEADER, nonce);
    requestHeaders.set(CSP_HEADER, csp);

    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set(CSP_HEADER, csp);
    response.headers.set(NONCE_HEADER, nonce);
    response.headers.set('X-RateLimit-Limit', String(cfg.max));
    response.headers.set('X-RateLimit-Remaining', String(rl.remaining));
    response.headers.set('X-RateLimit-Tier', tier);
    return withCredentialHeaders(response, pathname);
  }

  const nonce = generateNonce();
  const csp = buildCspHeader(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER, csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CSP_HEADER, csp);
  response.headers.set(NONCE_HEADER, nonce);
  return withCredentialHeaders(response, pathname);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
