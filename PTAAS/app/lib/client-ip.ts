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

export type ClientIpSource = 'header' | 'socket' | 'missing';

function isValidIpv4(value: string): boolean {
  const parts = value.split('.');
  if (parts.length !== 4) return false;
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return false;
    const n = Number(part);
    if (n < 0 || n > 255) return false;
  }
  return true;
}

function isValidIpv6(value: string): boolean {
  if (!value.includes(':') || /[^0-9a-fA-F:.]/.test(value)) return false;
  if (value.includes(':::')) return false;
  const halves = value.split('::');
  if (halves.length > 2) return false;
  const hasCompression = halves.length === 2;
  const left = halves[0] ? halves[0].split(':') : [];
  const rightRaw = halves[1] ? halves[1].split(':') : [];
  const right = [...rightRaw];
  let ipv4Groups = 0;
  const lastRight = right[right.length - 1];
  const lastLeft = !hasCompression ? left[left.length - 1] : undefined;
  if (lastRight && lastRight.includes('.')) {
    if (!isValidIpv4(lastRight)) return false;
    right.pop();
    ipv4Groups = 2;
  } else if (lastLeft && lastLeft.includes('.')) {
    if (!isValidIpv4(lastLeft)) return false;
    left.pop();
    ipv4Groups = 2;
  }
  const groups = [...left, ...right];
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return false;
  }
  const total = groups.length + ipv4Groups;
  return hasCompression ? total < 8 : total === 8;
}

/** Validação pura de IPv4/IPv6 (compatível com Edge Runtime e Node). */
function isValidIp(value: string): boolean {
  return isValidIpv4(value) || isValidIpv6(value);
}

/**
 * IP do cliente com a política de proxy acima; `'unknown'` se nada houver ou
 * se o valor não for um IPv4/IPv6 válido.
 *
 * Apenas o proxy de confiança (Caddy, que sobrescreve `X-Real-IP` e
 * `X-Forwarded-For` com `{client_ip}`) deve preencher estes cabeçalhos; o Next
 * escuta apenas em loopback (`127.0.0.1:3100`).
 */
export function resolveClientIpFromHeaders(headers: IpHeaderBag): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real && isValidIp(real)) return real;
  const forwarded = lastForwardedHop(headers.get('x-forwarded-for'));
  if (forwarded && isValidIp(forwarded)) return forwarded;
  return 'unknown';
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
  if (real && isValidIp(real)) {
    return { ip: real, source: 'header' };
  }
  const forwarded = lastForwardedHop(request.headers.get('x-forwarded-for'));
  if (forwarded && isValidIp(forwarded)) {
    return { ip: forwarded, source: 'header' };
  }
  const maybeSocketIp = (request as unknown as { ip?: unknown }).ip;
  const socketIp = typeof maybeSocketIp === 'string' ? maybeSocketIp.trim() : '';
  if (socketIp && isValidIp(socketIp)) {
    return { ip: socketIp, source: 'socket' };
  }
  return { ip: null, source: 'missing' };
}
