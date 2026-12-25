import { type NextRequest, NextResponse } from 'next/server';
import { buildCspHeader, CSP_HEADER, generateNonce, NONCE_HEADER } from './lib/csp';
import { classOf, clientIp, take, type RlClass } from './lib/edge-limit';
import { gate, headerBag, isHostile, markHostile } from './lib/bots';
import { secLog } from './lib/security-log';
import { canaryFor, isLimitExempt, tarpitFor, trapFor } from './lib/deception';
import { isAdminIpAllowed, isAdminPath, resolveAdminClientIp } from './lib/admin-ip';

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

/** O tier e um oraculo: diz ao atacante se ele foi classificado. So expoe a pedido. */
const EXPOSE_TIER = process.env.PROFANUS_EXPOSE_TIER === '1';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const MAX_ACTIVE_TARPITS = 16;
let activeTarpits = 0;

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Sanidade do pedido: Host obrigatorio e de tamanho razoavel, URL nao gigante.
  // Host: o cabecalho quando existe; senao o da URL (um proxy pode remove-lo).
  const host = request.headers.get('host') || request.nextUrl.host || '';
  if (!host || host.length > 253) {
    secLog({ ev: 'bad_host', ip: clientIp(request), status: 400 });
    return gateError(pathname, 400, 'bad_request', 'Bad Host');
  }
  // Allowlist de Host: sem proxy, o Host e escolhido pelo cliente (Host header injection).
  const hostname = (host.split(':')[0] ?? '').toLowerCase();
  const allowedHosts = (process.env.PROFANUS_HOSTS ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (allowedHosts.length === 0) {
    if (process.env.NODE_ENV === 'production') {
      secLog({ ev: 'misdirected_host', ip: clientIp(request), status: 503, reason: 'hosts_unconfigured' });
      return gateError(pathname, 503, 'service_unavailable', 'Host allowlist not configured');
    }
  } else if (!allowedHosts.includes(hostname)) {
    secLog({ ev: 'misdirected_host', ip: clientIp(request), status: 421, reason: hostname });
    return gateError(pathname, 421, 'bad_request', 'Misdirected Request');
  }

  // Canonicalizacao de host (SEO): www.profanus.com.br redireciona 301 para o apex.
  if (hostname === 'www.profanus.com.br') {
    const target = new URL(`https://profanus.com.br${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(target, 301);
  }

  if (request.nextUrl.href.length > 8192) {
    secLog({ ev: 'uri_too_long', ip: clientIp(request), status: 414 });
    return gateError(pathname, 414, 'bad_request', 'URI too long');
  }

  // Painel e APIs de operador: quando PROFANUS_ADMIN_ALLOWED_IPS está definido,
  // responde 404 para qualquer IP fora da allowlist antes de tocar na app/BD.
  if (isAdminPath(pathname)) {
    const adminIp = resolveAdminClientIp(request.headers);
    if (!isAdminIpAllowed(adminIp)) {
      secLog({ ev: 'admin_ip_denied', ip: adminIp, route: pathname, status: 404 });
      return gateError(pathname, 404, 'not_found', 'Not found');
    }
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
    secLog({ ev: 'trap', ip, route: pathname, status: 200, reason: 'canonical' });
    return new NextResponse('ok', {
      status: 200,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  // Iscos: o caminho que um scanner tenta primeiro devolve uma "fuga" plausivel,
  // com canario rastreavel, em vez de um 404 que nao marca ninguem. Vem antes do
  // limite: o atacante marcado continua a ver a isca (e a desperdicar tempo nela).
  const bait = trapFor(pathname);
  if (bait) {
    const wasHostile = isHostile(ip);
    markHostile(ip);
    secLog({ ev: 'trap', ip, route: pathname, status: 200, reason: bait.name });
    if (!wasHostile && activeTarpits < MAX_ACTIVE_TARPITS) {
      activeTarpits += 1;
      try {
        await sleep(tarpitFor(pathname, ip));
      } finally {
        activeTarpits = Math.max(0, activeTarpits - 1);
      }
    }
    return new NextResponse(bait.body(canaryFor(ip, pathname)), {
      status: 200,
      headers: { 'Content-Type': bait.contentType, 'Cache-Control': 'no-store' },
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
  if (!pathname.startsWith('/_next/') && !isLimitExempt(pathname)) {
    const base: RlClass = classOf(pathname, request.method);
    const cfg: RlClass = { max: Math.min(base.max, decision.limit.max), windowSec: base.windowSec };
    const tier = decision.classification.verdict + (decision.limit.max === 6 ? '+hostile' : '');
    // Chave apenas por classe de rota + IP: variar User-Agent/Accept não multiplica a cota.
    const bucketClass =
      pathname.startsWith('/api/auth/login') || pathname.startsWith('/api/auth/register')
        ? 'login'
        : pathname.startsWith('/api/internal/') || pathname.startsWith('/api/webhooks/')
          ? 'hmac'
          : pathname.startsWith('/api/')
            ? request.method === 'GET' || request.method === 'HEAD'
              ? 'api'
              : 'write'
            : 'page';
    const rl = take(`${bucketClass}:${ip}`, cfg);
    if (!rl.ok) {
      secLog({ ev: 'rate_limit', ip, route: pathname, status: 429, tier });
      return gateError(pathname, 429, 'rate_limited', 'Too many requests', {
        'Retry-After': String(rl.resetIn),
        'X-RateLimit-Limit': String(cfg.max),
        'X-RateLimit-Remaining': '0',
        ...(EXPOSE_TIER ? { 'X-RateLimit-Tier': tier } : {}),
      });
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
    if (pathname.startsWith('/p/')) response.headers.set('Cache-Control', 'no-store');
    if (EXPOSE_TIER) response.headers.set('X-RateLimit-Tier', tier);
    return response;
  }

  const nonce = generateNonce();
  const csp = buildCspHeader(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER, csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CSP_HEADER, csp);
  response.headers.set(NONCE_HEADER, nonce);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
