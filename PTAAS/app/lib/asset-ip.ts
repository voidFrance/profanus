/**
 * Um alvo `ip` tem de ser PÚBLICO. O motor roda no host: loopback, RFC1918,
 * link-local (169.254.169.254 é o metadata da cloud), CGNAT e ULA viram SSRF
 * contra a própria máquina ou a rede onde ela vive. Só `unicast` passa; o bloco
 * de benchmarking 198.18.0.0/15 fica de fora à mão porque a lib o chama de
 * unicast, e os blocos de documentação (203.0.113/24 e afins) a lib já marca
 * como `reserved`.
 */
import net from 'node:net';
import ipaddr from 'ipaddr.js';

export function isPublicAddress(addr: ipaddr.Address): boolean {
  if (addr.kind() === 'ipv6') {
    const v6 = addr as ipaddr.IPv6;
    if (v6.isIPv4MappedAddress()) return isPublicAddress(v6.toIPv4Address());
  }
  // unspecified (0.0.0.0/::), broadcast, multicast, linkLocal (169.254/16,
  // fe80::/10), loopback (127/8, ::1), private (10/8, 172.16/12, 192.168/16),
  // carrierGradeNat (100.64/10), uniqueLocal (fc00::/7), reserved (192.0.0/24,
  // 240/4, 203.0.113/24) — todos caem aqui.
  if (addr.range() !== 'unicast') return false;
  if (addr.kind() === 'ipv4') {
    const [a, b] = (addr as ipaddr.IPv4).octets;
    if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15, RFC 2544
  }
  return true;
}

export function isValidIpAsset(raw: string): boolean {
  const val = raw.trim();
  if (net.isIP(val) === 0) return false;
  try {
    return isPublicAddress(ipaddr.parse(val));
  } catch {
    return false;
  }
}
