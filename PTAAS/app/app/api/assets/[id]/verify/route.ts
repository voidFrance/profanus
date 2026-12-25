import crypto from 'node:crypto';
import type { LookupAddress } from 'node:dns';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { and, eq, isNull, lte, or } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets } from '@/db/schema';
import { apiError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { ForbiddenError, requireRequestAuth, UnauthorizedError } from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseParams } from '@/lib/validate';

const verifyParamsSchema = z.object({
  id: z.string().uuid(),
});

const NETWORK_TIMEOUT_MS = 4000;
const MAX_WELL_KNOWN_BYTES = 4096;
/** Validade da prova de posse (docs/PLANO-AUTORIZACAO.md, F1). */
const VERIFICATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Respostas DNS que provam ausência do nome sondado (e logo, ausência de curinga). */
const DNS_NO_RECORD = new Set(['ENOTFOUND', 'ENODATA']);

type VerificationChannel = 'dns_txt' | 'well_known';

interface OwnershipProof {
  channel: VerificationChannel;
  /** Evidência bruta: o que o DNS/HTTP devolveu, tal e qual. */
  evidence: Record<string, unknown>;
  /** IP do alvo no momento da prova. */
  ip: string | null;
}

interface OwnershipResult {
  proof: OwnershipProof | null;
  /** Recusa explícita (≠ "token ainda não publicado"). */
  rejected: 'wildcard_txt' | null;
}

interface WellKnownHit {
  url: string;
  status: number;
  remoteAddress: string | null;
  bytes: number;
  bodySha256: string;
  body: string;
}

const NO_PROOF: OwnershipResult = { proof: null, rejected: null };

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function matchesVerifyToken(candidate: string, expectedToken: string): boolean {
  const trimmed = candidate.trim();
  return (
    constantTimeEquals(trimmed, expectedToken) ||
    constantTimeEquals(trimmed, `profanus-verify=${expectedToken}`)
  );
}

function isPublicIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts as [number, number, number, number];
  if (a === 0) return false; // 0.0.0.0/8
  if (a === 10) return false; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10
  if (a === 127) return false; // 127.0.0.0/8
  if (a === 169 && b === 254) return false; // 169.254.0.0/16
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return false; // 192.0.0.0/24 IETF protocol assignments
  if (a === 192 && b === 168) return false; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15 benchmarking
  if (a >= 224) return false; // multicast & reserved
  return true;
}

function parseIpv6Groups(rawIp: string): number[] | null {
  if (rawIp.includes('%')) return null;
  const lower = rawIp.toLowerCase();
  const dblIdx = lower.indexOf('::');
  if (dblIdx !== -1 && lower.indexOf('::', dblIdx + 2) !== -1) {
    return null;
  }

  const expandSide = (side: string): number[] | null => {
    if (!side) return [];
    const parts = side.split(':');
    const out: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      if (part.includes('.')) {
        if (i !== parts.length - 1) return null;
        const octets = part.split('.').map(Number);
        if (
          octets.length !== 4 ||
          octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)
        ) {
          return null;
        }
        out.push(((octets[0]! << 8) | octets[1]!) >>> 0);
        out.push(((octets[2]! << 8) | octets[3]!) >>> 0);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
        out.push(Number.parseInt(part, 16));
      }
    }
    return out;
  };

  if (dblIdx === -1) {
    const groups = expandSide(lower);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = expandSide(lower.slice(0, dblIdx));
  const right = expandSide(lower.slice(dblIdx + 2));
  if (!left || !right) return null;
  const missing = 8 - (left.length + right.length);
  if (missing < 1) return null;
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function hextetsToIpv4(hi: number, lo: number): string {
  return `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
}

function isPublicIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();
  const family = net.isIP(ip);
  if (family === 4) return isPublicIpv4(ip);
  if (family === 6) {
    const g = parseIpv6Groups(ip);
    if (!g) return false;
    const [g0, g1, g2, g3, g4, g5, g6, g7] = g as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];

    const allZeroPrefix64 = g0 === 0 && g1 === 0 && g2 === 0 && g3 === 0;
    // ::/128 (unspecified) and ::1/128 (loopback)
    if (allZeroPrefix64 && g4 === 0 && g5 === 0 && g6 === 0 && (g7 === 0 || g7 === 1)) {
      return false;
    }
    // ::ffff:0:0/96 (IPv4-mapped) and ::/96 (IPv4-compatible)
    if (allZeroPrefix64 && g4 === 0 && (g5 === 0xffff || g5 === 0)) {
      return isPublicIpv4(hextetsToIpv4(g6, g7));
    }
    // NAT64 64:ff9b::/96 and 64:ff9b:1::/48
    if (g0 === 0x0064 && g1 === 0xff9b && ((g2 === 0 && g3 === 0 && g4 === 0 && g5 === 0) || g2 === 1)) {
      return false;
    }
    // Discard 100::/64
    if (g0 === 0x0100 && g1 === 0 && g2 === 0 && g3 === 0) return false;
    // Teredo 2001::/32 and Benchmarking 2001:2::/48
    if (g0 === 0x2001 && (g1 === 0x0000 || g1 === 0x0002)) return false;
    // 6to4 2002::/16 (embeds IPv4 in g1:g2)
    if (g0 === 0x2002) {
      return isPublicIpv4(hextetsToIpv4(g1, g2));
    }
    // Documentation 2001:db8::/32
    if (g0 === 0x2001 && g1 === 0x0db8) return false;
    // ULA fc00::/7
    if ((g0 & 0xfe00) === 0xfc00) return false;
    // Link-local fe80::/10 and deprecated site-local fec0::/10
    if ((g0 & 0xffc0) === 0xfe80 || (g0 & 0xffc0) === 0xfec0) return false;
    // Multicast ff00::/8
    if ((g0 & 0xff00) === 0xff00) return false;
    return true;
  }
  return false;
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Timeout')), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

interface DnsTxtHit {
  name: string;
  records: string[][];
}

async function checkDnsTxt(domain: string, token: string): Promise<DnsTxtHit | null> {
  const names = [domain, `_profanus.${domain}`];
  for (const name of names) {
    try {
      const records = await withTimeout(dns.resolveTxt(name), NETWORK_TIMEOUT_MS);
      for (const chunks of records) {
        const txt = chunks.join('');
        if (matchesVerifyToken(txt, token)) {
          return { name, records };
        }
      }
    } catch {
      // Network/DNS failures must fall back cleanly to pending.
    }
  }
  return null;
}

/**
 * Curinga TXT (`*.dominio`) responde por qualquer nome sem nó próprio — inclusive
 * `_profanus.dominio` — e "prova" posse de quem só controla o curinga. Um nome
 * aleatório no mesmo nível tem de dar NXDOMAIN/NODATA ou TXT sem o token.
 * Timeout/SERVFAIL = inconclusivo: não aceita a prova por DNS.
 */
async function probeWildcardTxt(
  domain: string,
  token: string,
): Promise<{ name: string; outcome: 'absent' | 'no_token' | 'wildcard' | 'inconclusive' }> {
  const name = `_profanus.${crypto.randomUUID()}.${domain}`;
  try {
    const records = await withTimeout(dns.resolveTxt(name), NETWORK_TIMEOUT_MS);
    const hit = records.some((chunks) => matchesVerifyToken(chunks.join(''), token));
    return { name, outcome: hit ? 'wildcard' : 'no_token' };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return {
      name,
      outcome: code !== undefined && DNS_NO_RECORD.has(code) ? 'absent' : 'inconclusive',
    };
  }
}

async function resolvePublicIp(host: string): Promise<string | null> {
  try {
    const addrs = await withTimeout(dns.lookup(host, { all: true }), NETWORK_TIMEOUT_MS);
    return addrs.find((entry) => isPublicIp(entry.address))?.address ?? null;
  } catch {
    return null;
  }
}

function fetchWellKnownToken(
  rawUrl: string,
  token: string,
  pinnedAddrs?: LookupAddress[],
): Promise<WellKnownHit | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: WellKnownHit | null) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };

    const parsed = new URL(rawUrl);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const lookup: net.LookupFunction | undefined =
      pinnedAddrs && pinnedAddrs.length > 0
        ? (_hostname, opts, cb) => {
            if (opts && typeof opts === 'object' && opts.all) {
              cb(null, pinnedAddrs);
              return;
            }
            const first = pinnedAddrs[0]!;
            cb(null, first.address, first.family);
          }
        : undefined;

    const req = transport.request(
      parsed,
      {
        method: 'GET',
        timeout: NETWORK_TIMEOUT_MS,
        ...(lookup ? { lookup } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        // Capturado já: depois do 'end' o socket pode ter sido solto.
        const remoteAddress = res.socket?.remoteAddress ?? null;
        if (status < 200 || status >= 300) {
          res.resume();
          finish(null);
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on('data', (chunk: Buffer | string) => {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, 'utf8');
          const remaining = MAX_WELL_KNOWN_BYTES - total;
          if (remaining > 0) {
            chunks.push(buf.subarray(0, remaining));
            total += Math.min(buf.byteLength, remaining);
          }
          if (total >= MAX_WELL_KNOWN_BYTES) {
            res.destroy();
          }
        });

        const checkBody = () => {
          const buf = Buffer.concat(chunks, total);
          const text = buf.toString('utf8');
          for (const line of text.split(/\r?\n/)) {
            if (matchesVerifyToken(line, token)) {
              finish({
                url: rawUrl,
                status,
                remoteAddress,
                bytes: total,
                bodySha256: crypto.createHash('sha256').update(buf).digest('hex'),
                body: text,
              });
              return;
            }
          }
          finish(null);
        };

        res.on('end', checkBody);
        res.on('close', checkBody);
        res.on('error', () => finish(null));
      },
    );

    req.on('timeout', () => {
      req.destroy(new Error('Timeout'));
      finish(null);
    });
    req.on('error', () => finish(null));
    req.end();
  });
}

async function verifyAssetOwnership(
  kind: string,
  value: string,
  token: string,
): Promise<OwnershipResult> {
  if (kind === 'domain') {
    let rejected: OwnershipResult['rejected'] = null;
    const txt = await checkDnsTxt(value, token);
    if (txt) {
      const probe = await probeWildcardTxt(value, token);
      if (probe.outcome === 'wildcard') {
        rejected = 'wildcard_txt';
      } else if (probe.outcome !== 'inconclusive') {
        return {
          rejected: null,
          proof: {
            channel: 'dns_txt',
            evidence: { name: txt.name, records: txt.records, wildcardProbe: probe },
            ip: await resolvePublicIp(value),
          },
        };
      }
      // Curinga ou sonda inconclusiva: DNS não vale; o well-known ainda pode provar.
    }

    let addrs: LookupAddress[];
    try {
      addrs = await withTimeout(dns.lookup(value, { all: true }), NETWORK_TIMEOUT_MS);
      if (addrs.length === 0 || addrs.some((entry) => !isPublicIp(entry.address))) {
        return { proof: null, rejected };
      }
    } catch {
      return { proof: null, rejected };
    }

    const hit = await fetchWellKnownToken(
      `https://${value}/.well-known/profanus-verify.txt`,
      token,
      addrs,
    );
    if (!hit) return { proof: null, rejected };
    return {
      rejected: null,
      proof: {
        channel: 'well_known',
        evidence: { ...hit, resolved: addrs },
        ip: hit.remoteAddress ?? addrs[0]!.address,
      },
    };
  }

  if (kind === 'ip') {
    if (!isPublicIp(value)) {
      return NO_PROOF;
    }
    const host = net.isIPv6(value) ? `[${value}]` : value;
    const hit =
      (await fetchWellKnownToken(`https://${host}/.well-known/profanus-verify.txt`, token)) ??
      (await fetchWellKnownToken(`http://${host}/.well-known/profanus-verify.txt`, token));
    if (!hit) return NO_PROOF;
    return { rejected: null, proof: { channel: 'well_known', evidence: { ...hit }, ip: value } };
  }

  return NO_PROOF;
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  let userId: string;
  let orgId: string;
  let apiKeyId: string | null = null;
  let actorId: string | null = null;
  try {
    const auth = await requireRequestAuth(request, { scope: 'write' });
    userId = auth.userId;
    orgId = auth.orgId;
    apiKeyId = auth.keyId ?? null;
    actorId = auth.actorId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const rl = await limitIpAndUser({
    scope: 'assets:verify',
    ip: getClientIp(request),
    userId,
    userMax: 120,
    ipMax: 240,
    windowSec: 3600,
  });
  if (!rl.ok) {
    return rateLimitExceededResponse(rl.resetAt);
  }
  if (apiKeyId) {
    const keyRl = await limitApiKey(apiKeyId, 'assets:verify', 120, 3600);
    if (!keyRl.ok) {
      return rateLimitExceededResponse(keyRl.resetAt);
    }
  }

  const parsedParams = await parseParams(context.params, verifyParamsSchema);
  if (!parsedParams.ok) {
    return parsedParams.response;
  }

  const assetId = parsedParams.data.id;

  const asset = await withTenant(orgId, async (tx) => {
    const rows = await tx
      .select({
        id: assets.id,
        kind: assets.kind,
        value: assets.value,
        verifyToken: assets.verifyToken,
        verifiedAt: assets.verifiedAt,
        verificationExpiresAt: assets.verificationExpiresAt,
      })
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
      .limit(1);
    return rows[0] ?? null;
  });

  if (!asset) {
    // 404 (não 403): um ativo de outra org não deve confirmar que existe.
    return notFound('Asset not found');
  }

  // Prova ainda válida: devolve sem tocar a rede. Vencida ou legada (sem validade): reverifica.
  if (
    asset.verifiedAt !== null &&
    asset.verificationExpiresAt !== null &&
    asset.verificationExpiresAt.getTime() > Date.now()
  ) {
    return NextResponse.json(
      {
        state: 'verified',
        verifiedAt: asset.verifiedAt,
        expiresAt: asset.verificationExpiresAt,
      },
      { status: 200 },
    );
  }

  const { proof, rejected } = await verifyAssetOwnership(
    asset.kind,
    asset.value,
    asset.verifyToken,
  );

  if (!proof) {
    return NextResponse.json(
      rejected ? { state: 'pending', reason: rejected } : { state: 'pending' },
      { status: 200 },
    );
  }

  const verifiedAt = new Date();
  const expiresAt = new Date(verifiedAt.getTime() + VERIFICATION_TTL_MS);
  const final = await withTenant(orgId, async (tx) => {
    const updated = await tx
      .update(assets)
      .set({
        verifiedAt,
        verifiedChannel: proof.channel,
        verifiedEvidence: { ...proof.evidence, at: verifiedAt.toISOString() },
        verifiedIp: proof.ip,
        verificationExpiresAt: expiresAt,
      })
      // Corrida entre dois verify: só grava quem encontra a prova ausente/vencida.
      .where(
        and(
          eq(assets.id, asset.id),
          eq(assets.orgId, orgId),
          or(isNull(assets.verificationExpiresAt), lte(assets.verificationExpiresAt, verifiedAt)),
        ),
      )
      .returning({
        verifiedAt: assets.verifiedAt,
        expiresAt: assets.verificationExpiresAt,
      });

    if (updated.length > 0) {
      await append(
        {
          orgId,
          actorId,
          action: 'asset.verify',
          payload: {
            assetId: asset.id,
            kind: asset.kind,
            value: asset.value,
            channel: proof.channel,
            ip: proof.ip,
            expiresAt: expiresAt.toISOString(),
          },
        },
        tx,
      );
      return { verifiedAt: updated[0]!.verifiedAt ?? verifiedAt, expiresAt: updated[0]!.expiresAt ?? expiresAt };
    }

    const existing = await tx
      .select({ verifiedAt: assets.verifiedAt, expiresAt: assets.verificationExpiresAt })
      .from(assets)
      .where(and(eq(assets.id, asset.id), eq(assets.orgId, orgId)))
      .limit(1);
    return {
      verifiedAt: existing[0]?.verifiedAt ?? verifiedAt,
      expiresAt: existing[0]?.expiresAt ?? expiresAt,
    };
  });

  return NextResponse.json(
    { state: 'verified', verifiedAt: final.verifiedAt, expiresAt: final.expiresAt, channel: proof.channel },
    { status: 200 },
  );
}
