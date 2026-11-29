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

/** IP do cliente com a política de proxy acima; `'unknown'` se nada houver. */
export function resolveClientIpFromHeaders(headers: IpHeaderBag): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real) return real;
  return lastForwardedHop(headers.get('x-forwarded-for')) ?? 'unknown';
}
