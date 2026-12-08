import type { NextRequest } from 'next/server';
import { resolveClientIpFromHeaders } from './client-ip.ts';

/** Limite de primeira linha (edge, memória, sem BD) — puro, para poder ser testado. */
export type RlClass = { max: number; windowSec: number };

export const MAX_KEYS = 5000;

const CLASSES: Record<string, RlClass> = {
  login: { max: 20, windowSec: 60 },
  hmac: { max: 120, windowSec: 60 },
  write: { max: 60, windowSec: 60 },
  api: { max: 240, windowSec: 60 },
  page: { max: 120, windowSec: 60 },
};

const buckets = new Map<string, number[]>();

export function classOf(path: string, method: string): RlClass {
  if (path.startsWith('/api/auth/login') || path.startsWith('/api/auth/register')) return CLASSES.login!;
  if (path.startsWith('/api/internal/') || path.startsWith('/api/webhooks/')) return CLASSES.hmac!;
  if (path.startsWith('/api/')) return method === 'GET' || method === 'HEAD' ? CLASSES.api! : CLASSES.write!;
  return CLASSES.page!;
}

export function resetEdgeLimits(): void {
  buckets.clear();
}

export function clientIp(request: NextRequest): string {
  return resolveClientIpFromHeaders(request.headers);
}

export function take(key: string, cfg: RlClass): { ok: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const windowMs = cfg.windowSec * 1000;
  if (buckets.size >= MAX_KEYS && !buckets.has(key)) {
    for (const [k, v] of buckets) {
      if (v.length === 0 || v[v.length - 1]! <= now - windowMs) buckets.delete(k);
    }
    if (buckets.size >= MAX_KEYS) {
      const victim = buckets.keys().next().value;
      if (victim !== undefined) buckets.delete(victim);
    }
  }
  const hits = (buckets.get(key) ?? []).filter((t) => t > now - windowMs);
  const resetIn = Math.max(1, Math.ceil(((hits[0] ?? now) + windowMs - now) / 1000));
  if (hits.length >= cfg.max) {
    buckets.set(key, hits);
    return { ok: false, remaining: 0, resetIn };
  }
  hits.push(now);
  buckets.set(key, hits);
  return { ok: true, remaining: cfg.max - hits.length, resetIn: cfg.windowSec };
}
