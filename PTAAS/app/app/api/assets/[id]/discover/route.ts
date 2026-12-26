import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { and, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { isValidIpAsset } from '@/lib/asset-ip';
import { append } from '@/lib/audit';
import { requireRequestAuth, resolveClientIp, UnauthorizedError } from '@/lib/auth';
import { CsrfError, requireCsrf } from '@/lib/csrf';
import { limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { parseParams } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const paramsSchema = z.object({ id: z.string().uuid() });

const FETCH_TIMEOUT_MS = 4000;
const MAX_BODY_BYTES = 250_000;
const MAX_JS_BUNDLES = 12;
const MAX_ENDPOINTS = 60;

type EndpointCategory = 'api' | 'auth' | 'admin' | 'graphql' | 'reset' | 'page';

interface DiscoveredEndpoint {
  path: string;
  category: EndpointCategory;
  source: string;
}

const NOISE_EXT_RE = /\.(?:png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|css|map|mp4|webm|pdf|zip|webmanifest)(?:\?|$)/i;
const ROUTE_RE =
  /(?:href|src|action)=["']([^"'#]+)["']|["'`](\/api\/[a-zA-Z0-9_./{}:-]+)["'`]|["'](\/(?:login|signin|register|signup|admin|dashboard|onboarding|checkout|debug|preview|graphql|docs|swagger|openapi|forgot|reset|logout|webhooks?)[a-zA-Z0-9_./{}:-]*)["']/gi;
const JS_RE =
  /(?:src=["']|["'])((?:\/_next\/static\/|\/assets\/|\/static\/)[^"'\s>\\]+\.js(?:\?[^"'\s>\\]*)?)/gi;

function classifyPath(p: string): EndpointCategory {
  const low = p.toLowerCase();
  if (low.includes('graphql')) return 'graphql';
  if (low.startsWith('/admin') || low.includes('/admin/')) return 'admin';
  if (low.includes('/forgot') || low.includes('/reset')) return 'reset';
  if (low.includes('/login') || low.includes('/signin') || low.includes('/signup') || low.includes('/register') || low.includes('/auth')) {
    return 'auth';
  }
  if (low.startsWith('/api/')) return 'api';
  return 'page';
}

function normalizeCandidatePath(raw: string, baseOrigin: string, targetHost: string): string | null {
  const cleaned = raw.replaceAll('\\/', '/').trim();
  if (!cleaned) return null;
  if (/^(?:data:|javascript:|mailto:|tel:|blob:)/i.test(cleaned)) return null;
  if (cleaned.includes('${') || cleaned.includes('$')) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned, baseOrigin);
  } catch {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== targetHost.toLowerCase()) return null;
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

  const pathname = parsed.pathname;
  if (!pathname || pathname.length > 160) return null;
  if (pathname.startsWith('/_next/')) return null;
  if (NOISE_EXT_RE.test(pathname)) return null;
  if (pathname.includes('{') && !pathname.includes('}')) return null;
  return pathname;
}

async function resolvePublicTarget(host: string): Promise<{ ip: string; family: 4 | 6 } | null> {
  if (net.isIP(host) !== 0) {
    if (!isValidIpAsset(host)) return null;
    return { ip: host, family: net.isIP(host) as 4 | 6 };
  }
  try {
    const res = await dns.lookup(host, { verbatim: false });
    if (!res.address || !isValidIpAsset(res.address)) return null;
    return { ip: res.address, family: res.family === 6 ? 6 : 4 };
  } catch {
    return null;
  }
}

interface FetchResult {
  status: number;
  body: string;
  contentType: string;
  finalUrl: string;
  finalHost: string;
  finalPinned: { ip: string; family: 4 | 6 };
}

function isAllowedSiblingHost(candidate: string, targetHost: string): boolean {
  const c = candidate.toLowerCase();
  const t = targetHost.toLowerCase();
  if (c === t) return true;
  if (c === `www.${t}`) return true;
  if (t.startsWith('www.') && c === t.slice(4)) return true;
  return false;
}

/**
 * Fetch GET com IP fixado (anti-DNS-rebinding/SSRF), limite de bytes e suporte
 * a redirect para host irmão (`www.`). Compatível com Node 20/22/24/26 (`all: true`).
 */
function fetchPinned(
  url: URL,
  pinned: { ip: string; family: 4 | 6 },
  targetHost: string,
  rootHost: string,
  redirectsLeft = 2,
): Promise<FetchResult> {
  return new Promise((resolve) => {
    const empty: FetchResult = {
      status: 0,
      body: '',
      contentType: '',
      finalUrl: url.toString(),
      finalHost: targetHost,
      finalPinned: pinned,
    };
    const isHttps = url.protocol === 'https:';
    const lib = isHttps ? https : http;
    const req = lib.request(
      {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        timeout: FETCH_TIMEOUT_MS,
        headers: {
          Host: targetHost,
          'User-Agent': 'Profanus-Discovery/1.0 (+https://profanus.com.br)',
          Accept: 'text/html,application/javascript,text/plain,application/xml;q=0.9,*/*;q=0.1',
        },
        lookup: (_h, opts, cb) => {
          const all = typeof opts === 'object' && opts !== null && Boolean(opts.all);
          if (all) {
            (cb as unknown as (err: null, addresses: { address: string; family: number }[]) => void)(
              null,
              [{ address: pinned.ip, family: pinned.family }],
            );
          } else {
            cb(null, pinned.ip, pinned.family);
          }
        },
        ...(isHttps ? { servername: net.isIP(targetHost) === 0 ? targetHost : undefined } : {}),
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === 'string' ? res.headers.location : '';
        if ([301, 302, 303, 307, 308].includes(status) && location && redirectsLeft > 0) {
          res.resume();
          try {
            const next = new URL(location, url);
            const nextHost = next.hostname.toLowerCase();
            if (isAllowedSiblingHost(nextHost, rootHost)) {
              void resolvePublicTarget(nextHost).then((nextPinned) => {
                if (!nextPinned) return resolve({ ...empty, status });
                void fetchPinned(next, nextPinned, nextHost, rootHost, redirectsLeft - 1).then(resolve);
              });
              return;
            }
          } catch {
            // Ignora redirect inválido.
          }
          resolve({ ...empty, status });
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          if (total >= MAX_BODY_BYTES) return;
          const remaining = MAX_BODY_BYTES - total;
          const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
          chunks.push(slice);
          total += slice.length;
        });
        res.on('end', () => {
          resolve({
            status,
            body: Buffer.concat(chunks).toString('utf8'),
            contentType: String(res.headers['content-type'] ?? ''),
            finalUrl: url.toString(),
            finalHost: targetHost,
            finalPinned: pinned,
          });
        });
        res.on('error', () => resolve(empty));
      },
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(empty);
    });
    req.on('error', () => resolve(empty));
    req.end();
  });
}

function scanText(
  text: string,
  source: string,
  baseOrigin: string,
  targetHost: string,
  found: Map<string, DiscoveredEndpoint>,
  jsUrls: Set<string>,
): void {
  ROUTE_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ROUTE_RE.exec(text)) !== null) {
    const raw = m[1] || m[2] || m[3] || '';
    const p = normalizeCandidatePath(raw, baseOrigin, targetHost);
    if (!p) continue;
    if (!found.has(p)) {
      found.set(p, { path: p, category: classifyPath(p), source });
    }
  }
  JS_RE.lastIndex = 0;
  let jm: RegExpExecArray | null;
  while ((jm = JS_RE.exec(text)) !== null) {
    const rawJs = (jm[1] || '').replaceAll('\\/', '/').trim();
    if (!rawJs) continue;
    try {
      const full = new URL(rawJs, baseOrigin);
      if (full.hostname.toLowerCase() === targetHost.toLowerCase() && jsUrls.size < MAX_JS_BUNDLES) {
        jsUrls.add(full.toString());
      }
    } catch {
      // Ignora URL malformada.
    }
  }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  let userId: string;
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request);
    if (auth.via !== 'session') {
      return apiError('forbidden', 'A descoberta de endpoints exige sessão de usuário', 403);
    }
    userId = auth.userId;
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    throw err;
  }

  const rl = await limitIpAndUser({
    scope: 'assets:discover',
    ip: resolveClientIp(request),
    userId,
    userMax: 20,
    ipMax: 40,
    windowSec: 3600,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const parsed = await parseParams(context.params, paramsSchema);
  if (!parsed.ok) return parsed.response;
  const assetId = parsed.data.id;

  try {
    const asset = await withTenant(orgId, async (tx) => {
      const [row] = await tx
        .select({
          id: assets.id,
          kind: assets.kind,
          value: assets.value,
          verifiedAt: assets.verifiedAt,
          verificationExpiresAt: assets.verificationExpiresAt,
        })
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
        .limit(1);
      return row ?? null;
    });

    if (!asset) return notFound('Asset not found');

    const now = Date.now();
    if (
      asset.verifiedAt === null ||
      asset.verificationExpiresAt === null ||
      asset.verificationExpiresAt.getTime() <= now
    ) {
      return apiError(
        'ownership_unproven',
        'Comprove a posse do alvo antes de fazer a varredura de endpoints.',
        409,
      );
    }

    const host = asset.value.trim().toLowerCase();
    const pinned = await resolvePublicTarget(host);
    if (!pinned) {
      return apiError(
        'validation_failed',
        'O alvo não resolveu para um endereço IP público acessível.',
        422,
      );
    }

    const scheme = asset.kind === 'domain' ? 'https' : 'http';
    const hostFormatted = net.isIPv6(host) ? `[${host}]` : host;
    let liveHost = host;
    let livePinned = pinned;
    let liveOrigin = `${scheme}://${hostFormatted}`;

    const found = new Map<string, DiscoveredEndpoint>();
    const jsUrls = new Set<string>();
    let pagesFetched = 0;

    // 1. Busca `/` primeiro para capturar eventual redirect canônico (ex.: apex -> www).
    const homeRes = await fetchPinned(new URL('/', liveOrigin), livePinned, liveHost, host);
    if (homeRes.status >= 200 && homeRes.status < 400 && homeRes.body) {
      pagesFetched += 1;
      try {
        const finalParsed = new URL(homeRes.finalUrl);
        liveHost = homeRes.finalHost;
        livePinned = homeRes.finalPinned;
        liveOrigin = finalParsed.origin;
      } catch {
        // Mantém origin inicial.
      }
      scanText(homeRes.body, '/', liveOrigin, liveHost, found, jsUrls);
    }

    // 2. robots.txt e sitemap.xml já no host ativo (ex.: www.agendapix.dev.br).
    for (const seedPath of ['/robots.txt', '/sitemap.xml']) {
      const res = await fetchPinned(new URL(seedPath, liveOrigin), livePinned, liveHost, host);
      if (res.status >= 200 && res.status < 400 && res.body) {
        pagesFetched += 1;
        scanText(res.body, seedPath, liveOrigin, liveHost, found, jsUrls);
        if (seedPath === '/robots.txt') {
          for (const line of res.body.split(/\r?\n/)) {
            const m = /^(?:disallow|allow):\s*(\/[^\s#]+)/i.exec(line.trim());
            if (!m?.[1]) continue;
            const p = normalizeCandidatePath(m[1], liveOrigin, liveHost);
            if (p && !found.has(p)) {
              found.set(p, { path: p, category: classifyPath(p), source: '/robots.txt' });
            }
          }
        }
      }
    }

    let jsFetched = 0;
    const jsList = [...jsUrls].slice(0, MAX_JS_BUNDLES);
    const jsResults = await Promise.all(
      jsList.map((jurl) => fetchPinned(new URL(jurl), livePinned, liveHost, host)),
    );
    for (let i = 0; i < jsResults.length; i += 1) {
      const r = jsResults[i];
      if (r && r.status === 200 && r.body) {
        jsFetched += 1;
        scanText(r.body, 'js', liveOrigin, liveHost, found, jsUrls);
      }
    }

    const catOrder: Record<EndpointCategory, number> = {
      api: 0,
      auth: 1,
      admin: 2,
      graphql: 3,
      reset: 4,
      page: 5,
    };
    const endpoints = [...found.values()]
      .sort((a, b) => catOrder[a.category] - catOrder[b.category] || a.path.localeCompare(b.path))
      .slice(0, MAX_ENDPOINTS);

    await withTenant(orgId, async (tx) => {
      const reg = await tx.execute<{ oid: string | null }>(
        sql`SELECT to_regclass('public.surface_discoveries')::text AS oid`,
      );
      if (reg.rows[0]?.oid) {
        for (const ep of endpoints.filter((e) => e.category !== 'page').slice(0, 40)) {
          await tx.execute(sql`
            INSERT INTO surface_discoveries (org_id, parent_asset_id, kind, value, state)
            VALUES (${orgId}::uuid, ${assetId}::uuid, 'api_route', ${ep.path}, 'new')
            ON CONFLICT (org_id, parent_asset_id, kind, value) DO NOTHING
          `);
        }
      }
      await append(
        {
          orgId,
          actorId: userId,
          action: 'asset.discover',
          payload: {
            assetId,
            host: liveHost,
            pagesFetched,
            jsFetched,
            endpointsCount: endpoints.length,
          },
        },
        tx,
      );
    });

    return NextResponse.json(
      {
        host: liveHost,
        scannedAt: new Date().toISOString(),
        stats: { pagesFetched, jsFetched },
        endpoints,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
