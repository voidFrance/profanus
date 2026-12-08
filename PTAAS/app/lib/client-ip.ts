/**
 * Resolução do IP do cliente atrás do proxy (puro, sem dependências).
 *
 * Política: `X-Real-IP` (posto pelo Caddy) manda. Sem ele, usa o ÚLTIMO salto de
 * `X-Forwarded-For`. O Caddy deste deploy escreve `X-Forwarded-For {remote_host}`
 * (overwrite), por isso o último salto é o que o nosso proxy escreveu; o primeiro
 * seria omissível pelo cliente se o proxy apenas acrescentasse.
 */

export interface IpHeaderBag {
  get(name: string): string | null;
}

/** Último salto do X-Forwarded-For, ou null se não houver nada utilizável. */
export function lastForwardedHop(forwardedFor: string | null | undefined): string | null {
  if (!forwardedFor) return null;
  const hops = forwardedFor
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean);
  return hops[hops.length - 1] ?? null;
}

import { isIP } from 'node:net';

export type ClientIpSource = 'header' | 'socket' | 'missing';

/** IP do cliente com a política de proxy acima; `'unknown'` se nada houver. */
export function resolveClientIpFromHeaders(headers: IpHeaderBag): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  return lastForwardedHop(headers.get('x-forwarded-for')) ?? 'unknown';
}

/**
 * Resolve IP válido (IPv4/IPv6) junto com sua origem (`header` | `socket` | `missing`).
 * Nunca devolve string inválida para colunas Postgres `inet`.
 */
export function resolveClientIpWithSource(request: Request): {
  ip: string | null;
  source: ClientIpSource;
} {
  const real = request.headers.get('x-real-ip')?.trim();
  if (real && isIP(real) !== 0) {
    return { ip: real, source: 'header' };
  }
  const forwarded = lastForwardedHop(request.headers.get('x-forwarded-for'));
  if (forwarded && isIP(forwarded) !== 0) {
    return { ip: forwarded, source: 'header' };
  }
  const maybeSocketIp = (request as unknown as { ip?: unknown }).ip;
  const socketIp = typeof maybeSocketIp === 'string' ? maybeSocketIp.trim() : '';
  if (socketIp && isIP(socketIp) !== 0) {
    return { ip: socketIp, source: 'socket' };
  }
  return { ip: null, source: 'missing' };
}
