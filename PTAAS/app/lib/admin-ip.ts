/**
 * Allowlist de IP para o painel `/admin` e rotas `/api/admin/*`.
 * Puro (sem imports Node) — compatível com Edge Runtime (`middleware.ts`) e `node --test`.
 *
 * Aceita IPv4, IPv6 ou CIDR separados por vírgula em `PROFANUS_ADMIN_ALLOWED_IPS`.
 * Se a variável estiver vazia/ausente, mantém o comportamento atual (gate apenas por sessão admin).
 * Quando definida, falha fechada: qualquer IP fora da lista ou ausente recebe 404.
 */
import { lastForwardedHop, type IpHeaderBag } from './client-ip.ts';

const ADMIN_PATH_RE = /^\/+(?:api\/+)?admin(?:\/|$)/i;

export function isAdminPath(pathname: string): boolean {
  const clean = pathname.split('?')[0]?.split('#')[0] ?? pathname;
  return ADMIN_PATH_RE.test(clean);
}

function parseIpv4ToBigInt(ip: string): bigint | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    value = (value << 8n) | BigInt(n);
  }
  return value;
}

function parseIpv6ToBigInt(ip: string): bigint | null {
  if (!ip.includes(':') || /[^0-9a-f:.]/i.test(ip)) return null;
  if (ip.includes(':::')) return null;

  const halves = ip.split('::');
  if (halves.length > 2) return null;
  const hasCompression = halves.length === 2;

  const left = halves[0] ? halves[0].split(':') : [];
  const rightRaw = halves[1] ? halves[1].split(':') : [];
  const right = [...rightRaw];

  let trailingIpv4: bigint | null = null;
  const lastRight = right[right.length - 1];
  const lastLeft = !hasCompression ? left[left.length - 1] : undefined;

  if (lastRight && lastRight.includes('.')) {
    trailingIpv4 = parseIpv4ToBigInt(lastRight);
    if (trailingIpv4 === null) return null;
    right.pop();
  } else if (lastLeft && lastLeft.includes('.')) {
    trailingIpv4 = parseIpv4ToBigInt(lastLeft);
    if (trailingIpv4 === null) return null;
    left.pop();
  }

  const ipv4Groups = trailingIpv4 !== null ? 2 : 0;
  const missing = 8 - (left.length + right.length + ipv4Groups);
  if (hasCompression ? missing < 1 : missing !== 0) return null;

  const groups: number[] = [];
  for (const g of left) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  if (hasCompression) {
    for (let i = 0; i < missing; i += 1) groups.push(0);
  }
  for (const g of right) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    groups.push(parseInt(g, 16));
  }

  let value = 0n;
  for (const g of groups) {
    value = (value << 16n) | BigInt(g);
  }
  if (trailingIpv4 !== null) {
    value = (value << 32n) | trailingIpv4;
  }
  return value;
}

const IPV4_MAPPED_PREFIX = 0xffffn << 32n;
const IPV4_MAPPED_MASK = ~0xffffffffn & ((1n << 128n) - 1n);

interface ParsedAddr {
  family: 4 | 6;
  value: bigint;
}

function parseAddress(raw: string): ParsedAddr | null {
  const ip = raw.trim().toLowerCase();
  if (!ip) return null;
  const v4 = parseIpv4ToBigInt(ip);
  if (v4 !== null) return { family: 4, value: v4 };
  const v6 = parseIpv6ToBigInt(ip);
  if (v6 !== null) {
    if ((v6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX) {
      return { family: 4, value: v6 & 0xffffffffn };
    }
    return { family: 6, value: v6 };
  }
  return null;
}

function matchesEntry(addr: ParsedAddr, entry: string): boolean {
  const slash = entry.indexOf('/');
  if (slash === -1) {
    const target = parseAddress(entry);
    return target !== null && target.family === addr.family && target.value === addr.value;
  }

  const baseRaw = entry.slice(0, slash).trim();
  const prefixRaw = entry.slice(slash + 1).trim();
  if (!/^(?:0|[1-9]\d{0,2})$/.test(prefixRaw)) return false;

  const base = parseAddress(baseRaw);
  if (!base || base.family !== addr.family) return false;

  const bits = addr.family === 4 ? 32 : 128;
  const prefix = Number(prefixRaw);
  if (prefix < 0 || prefix > bits) return false;
  if (prefix === 0) return true;

  const shift = BigInt(bits - prefix);
  return (addr.value >> shift) === (base.value >> shift);
}

export function parseAdminAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Resolve o IP do cliente para a checagem de admin:
 *   1. `X-Real-IP` (escrito pelo Caddy quando presente)
 *   2. `CF-Connecting-IP` (escrito pelo Cloudflare / cloudflared)
 *   3. Último salto de `X-Forwarded-For`
 */
export function resolveAdminClientIp(headers: IpHeaderBag): string {
  const real = headers.get('x-real-ip')?.trim();
  if (real && parseAddress(real) !== null) return real;

  const cf = headers.get('cf-connecting-ip')?.trim();
  if (cf && parseAddress(cf) !== null) return cf;

  const forwarded = lastForwardedHop(headers.get('x-forwarded-for'));
  if (forwarded && parseAddress(forwarded) !== null) return forwarded;

  return 'unknown';
}

export function isAdminIpAllowed(
  clientIp: string,
  allowlistRaw: string | undefined = process.env.PROFANUS_ADMIN_ALLOWED_IPS,
): boolean {
  const entries = parseAdminAllowlist(allowlistRaw);
  if (entries.length === 0) return true;

  const addr = parseAddress(clientIp);
  if (!addr) return false;

  return entries.some((entry) => matchesEntry(addr, entry));
}
