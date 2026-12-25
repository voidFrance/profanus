import type { Pool as PgPool } from 'pg';
import { resolveClientIpFromHeaders } from './client-ip.ts';

export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  resetAt: Date;
}

export interface IpUserRateLimitInput {
  scope: string;
  ip: string;
  userId: string;
  ipMax: number;
  userMax: number;
  windowSec: number;
  now?: Date;
}

const memoryStore = new Map<string, number[]>();
/** Teto de chaves no fallback em memória: sem isto, um atacante que roda o IP enche a heap. */
export const MEMORY_MAX_KEYS = 5000;

function pruneMemoryStore(now: Date, windowSec: number): void {
  const cutoff = now.getTime() - windowSec * 1000;
  for (const [k, v] of memoryStore) {
    if (v.length === 0 || v[v.length - 1]! <= cutoff) memoryStore.delete(k);
  }
}

let cachedPoolUrl: string | undefined;
let cachedPool: PgPool | null = null;
let schemaReadyPromise: Promise<void> | null = null;

async function getPgPool(databaseUrl: string): Promise<PgPool> {
  if (cachedPool && cachedPoolUrl === databaseUrl) {
    return cachedPool;
  }
  const previousPool = cachedPool;
  const { Pool } = await import('pg');
  cachedPoolUrl = databaseUrl;
  cachedPool = new Pool({ connectionString: databaseUrl });
  schemaReadyPromise = null;
  if (previousPool) {
    void previousPool.end().catch(() => {});
  }
  return cachedPool;
}

export async function ensureRateLimitsTable(pool: PgPool): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const check = await pool.query<{ exists: boolean }>(
        "SELECT to_regclass('public.rate_limits') IS NOT NULL AS exists",
      );
      if (check.rows[0]?.exists) {
        return;
      }
      await pool.query(`
        CREATE TABLE IF NOT EXISTS rate_limits (
          key text NOT NULL,
          ts timestamptz NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS rate_limits_key_ts_idx ON rate_limits (key, ts);
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

export function clearRateLimitMemoryStore(): void {
  memoryStore.clear();
}

export function getClientIp(request: Request): string {
  return resolveClientIpFromHeaders(request.headers);
}

export function retryAfterSeconds(resetAt: Date, now: Date = new Date()): number {
  const diffMs = resetAt.getTime() - now.getTime();
  return Math.max(1, Math.ceil(diffMs / 1000));
}

export function rateLimitExceededResponse(resetAt: Date, now: Date = new Date()): Response {
  const retryAfter = retryAfterSeconds(resetAt, now);
  return Response.json(
    { code: 'rate_limited', message: 'Too many requests' },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfter),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.floor(resetAt.getTime() / 1000)),
        'Cache-Control': 'no-store',
      },
    },
  );
}

function limitInMemory(
  key: string,
  max: number,
  windowSec: number,
  now: Date,
): RateLimitResult {
  const nowMs = now.getTime();
  const windowMs = windowSec * 1000;
  const cutoff = nowMs - windowMs;

  if (max === 0) {
    return {
      ok: false,
      remaining: 0,
      resetAt: new Date(nowMs + windowMs),
    };
  }

  if (memoryStore.size >= MEMORY_MAX_KEYS && !memoryStore.has(key)) {
    pruneMemoryStore(now, Math.max(windowSec, 60));
    if (memoryStore.size >= MEMORY_MAX_KEYS) {
      const victim = memoryStore.keys().next().value;
      if (victim !== undefined) memoryStore.delete(victim);
    }
  }

  const existing = memoryStore.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length === 0) {
    memoryStore.delete(key);
  }

  if (active.length < max) {
    active.push(nowMs);
    memoryStore.set(key, active);
    const oldest = Math.min(...active);
    return {
      ok: true,
      remaining: max - active.length,
      resetAt: new Date(oldest + windowMs),
    };
  }

  memoryStore.set(key, active);
  const oldest = Math.min(...active);
  return {
    ok: false,
    remaining: 0,
    resetAt: new Date(oldest + windowMs),
  };
}

interface PgRateLimitRow {
  prev_count: number | string;
  oldest_ts: Date | string | null;
  inserted_ts: Date | string | null;
}

async function limitInPostgres(
  databaseUrl: string,
  key: string,
  max: number,
  windowSec: number,
  now: Date,
): Promise<RateLimitResult> {
  const pool = await getPgPool(databaseUrl);
  await ensureRateLimitsTable(pool);

  const windowMs = windowSec * 1000;
  if (max === 0) {
    return {
      ok: false,
      remaining: 0,
      resetAt: new Date(now.getTime() + windowMs),
    };
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);

    const res = await client.query<PgRateLimitRow>(
      `
      WITH
        pruned AS (
          DELETE FROM rate_limits
          WHERE key = $1
            AND ts <= $2::timestamptz - make_interval(secs => $3)
        ),
        existing AS (
          SELECT COUNT(*)::int AS cnt, MIN(ts) AS oldest_ts
          FROM rate_limits
          WHERE key = $1
            AND ts > $2::timestamptz - make_interval(secs => $3)
        ),
        inserted AS (
          INSERT INTO rate_limits (key, ts)
          SELECT $1, $2::timestamptz
          FROM existing
          WHERE existing.cnt < $4
          RETURNING ts
        )
      SELECT
        existing.cnt AS prev_count,
        existing.oldest_ts,
        (SELECT ts FROM inserted LIMIT 1) AS inserted_ts
      FROM existing
      `,
      [key, now.toISOString(), windowSec, max],
    );

    await client.query('COMMIT');

    const row = res.rows[0];
    if (!row) {
      throw new Error('Rate limit query returned no rows');
    }

    const prevCount = Number(row.prev_count);
    const insertedTs = row.inserted_ts ? new Date(row.inserted_ts) : null;
    const oldestTs = row.oldest_ts ? new Date(row.oldest_ts) : null;

    if (insertedTs !== null) {
      const anchor = oldestTs ?? insertedTs;
      return {
        ok: true,
        remaining: Math.max(0, max - (prevCount + 1)),
        resetAt: new Date(anchor.getTime() + windowMs),
      };
    }

    const anchor = oldestTs ?? now;
    return {
      ok: false,
      remaining: 0,
      resetAt: new Date(anchor.getTime() + windowMs),
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Sliding-window rate limiter backed by Postgres (`rate_limits` table),
 * falling back to an in-memory Map when DATABASE_URL is not configured.
 */
export async function limit(
  key: string,
  max: number,
  windowSec: number,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  if (!key) {
    throw new RangeError('Rate limit key must be non-empty');
  }
  if (!Number.isInteger(max) || max < 0) {
    throw new RangeError('Rate limit max must be a non-negative integer');
  }
  if (!Number.isFinite(windowSec) || windowSec <= 0) {
    throw new RangeError('Rate limit windowSec must be positive');
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    return limitInMemory(key, max, windowSec, now);
  }

  return limitInPostgres(databaseUrl, key, max, windowSec, now);
}

export const LOGIN_WINDOW_SEC = 900;
export const LOGIN_IP_MAX = 20;
export const LOGIN_EMAIL_MAX = 10;

/**
 * Enforces sliding-window rate limit for login attempts by client IP.
 */
export async function limitLoginIp(ip: string, now: Date = new Date()): Promise<RateLimitResult> {
  return limit(`login:ip:${ip}`, LOGIN_IP_MAX, LOGIN_WINDOW_SEC, now);
}

/**
 * Enforces sliding-window rate limit for login attempts by normalized email.
 */
export async function limitLoginEmail(
  email: string,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const normalized = email.trim().toLowerCase();
  return limit(`login:email:${normalized}`, LOGIN_EMAIL_MAX, LOGIN_WINDOW_SEC, now);
}

// ---------------------------------------------------------------------------
// Bloqueio por conta (pentest 2026-11-30, L1): conta só falhas, na janela de
// login. A partir da 5.ª falha cada tentativa espera 30 s, dobrando até 900 s,
// contados da última falha. Vale igual para e-mail inexistente: não revela conta.
// ---------------------------------------------------------------------------

export const LOGIN_FAIL_FREE = 5;
export const LOGIN_BACKOFF_BASE_SEC = 30;
export const LOGIN_BACKOFF_MAX_SEC = 900;

export function loginBackoffSec(failures: number): number {
  if (failures < LOGIN_FAIL_FREE) return 0;
  return Math.min(
    LOGIN_BACKOFF_BASE_SEC * 2 ** (failures - LOGIN_FAIL_FREE),
    LOGIN_BACKOFF_MAX_SEC,
  );
}

function loginFailureKey(email: string): string {
  return `login:${email.trim().toLowerCase()}`;
}

interface FailureWindow {
  count: number;
  lastMs: number | null;
}

async function readFailures(key: string, now: Date): Promise<FailureWindow> {
  const windowMs = LOGIN_WINDOW_SEC * 1000;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    const active = (memoryStore.get(key) ?? []).filter((ts) => ts > now.getTime() - windowMs);
    if (active.length === 0) memoryStore.delete(key);
    else memoryStore.set(key, active);
    return { count: active.length, lastMs: active.length ? Math.max(...active) : null };
  }
  const pool = await getPgPool(databaseUrl);
  await ensureRateLimitsTable(pool);
  const res = await pool.query<{ cnt: number; last_ts: Date | string | null }>(
    `
    WITH pruned AS (
      DELETE FROM rate_limits
      WHERE key = $1 AND ts <= $2::timestamptz - make_interval(secs => $3)
    )
    SELECT COUNT(*)::int AS cnt, MAX(ts) AS last_ts
    FROM rate_limits
    WHERE key = $1 AND ts > $2::timestamptz - make_interval(secs => $3)
    `,
    [key, now.toISOString(), LOGIN_WINDOW_SEC],
  );
  const row = res.rows[0];
  return {
    count: Number(row?.cnt ?? 0),
    lastMs: row?.last_ts ? new Date(row.last_ts).getTime() : null,
  };
}

/** Bloqueado se a conta já passou de 5 falhas e o backoff desde a última ainda corre. */
export async function checkLoginLockout(
  email: string,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  const { count, lastMs } = await readFailures(loginFailureKey(email), now);
  const waitSec = loginBackoffSec(count);
  if (waitSec > 0 && lastMs !== null) {
    const until = lastMs + waitSec * 1000;
    if (now.getTime() < until) {
      return { ok: false, remaining: 0, resetAt: new Date(until) };
    }
  }
  return { ok: true, remaining: Math.max(0, LOGIN_FAIL_FREE - count), resetAt: now };
}

export async function recordLoginFailure(email: string, now: Date = new Date()): Promise<void> {
  const key = loginFailureKey(email);
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    if (memoryStore.size >= MEMORY_MAX_KEYS && !memoryStore.has(key)) {
      pruneMemoryStore(now, LOGIN_WINDOW_SEC);
      if (memoryStore.size >= MEMORY_MAX_KEYS) {
        const victim = memoryStore.keys().next().value;
        if (victim !== undefined) memoryStore.delete(victim);
      }
    }
    const list = memoryStore.get(key) ?? [];
    list.push(now.getTime());
    memoryStore.set(key, list);
    return;
  }
  const pool = await getPgPool(databaseUrl);
  await ensureRateLimitsTable(pool);
  await pool.query('INSERT INTO rate_limits (key, ts) VALUES ($1, $2::timestamptz)', [
    key,
    now.toISOString(),
  ]);
}

/** Login com sucesso zera o contador de falhas da conta. */
export async function clearLoginFailures(email: string): Promise<void> {
  const key = loginFailureKey(email);
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    memoryStore.delete(key);
    return;
  }
  const pool = await getPgPool(databaseUrl);
  await ensureRateLimitsTable(pool);
  await pool.query('DELETE FROM rate_limits WHERE key = $1', [key]);
}

export interface RouteRateLimitInput {
  /** Prefixo lógico da rota (e.g. `assets:create`). */
  scope: string;
  /** Identidade do chamador: `key:<id>`, `user:<id>` ou `ip:<x>`. */
  subject: string;
  max: number;
  windowSec: number;
  now?: Date;
}

function isOperationalRateLimitDisabled(): boolean {
  return process.env.PROFANUS_DISABLE_RATE_LIMIT === '1';
}

function unlimitedResult(now: Date = new Date()): RateLimitResult {
  return { ok: true, remaining: 999_999, resetAt: new Date(now.getTime() + 60_000) };
}

/** Limite por rota + identidade (chave de API, utilizador ou IP). */
export async function limitRoute(input: RouteRateLimitInput): Promise<RateLimitResult> {
  if (isOperationalRateLimitDisabled()) {
    return unlimitedResult(input.now ?? new Date());
  }
  return limit(
    `route:${input.scope}:${input.subject}`,
    input.max,
    input.windowSec,
    input.now ?? new Date(),
  );
}

/** Limite específico de uma chave de API numa rota. */
export async function limitApiKey(
  keyId: string,
  scope: string,
  max: number,
  windowSec: number,
  now: Date = new Date(),
): Promise<RateLimitResult> {
  if (isOperationalRateLimitDisabled()) {
    return unlimitedResult(now);
  }
  return limitRoute({ scope, subject: `key:${keyId}`, max, windowSec, now });
}

/**
 * Enforces sliding-window rate limits by both user ID and client IP.
 */
export async function limitIpAndUser(input: IpUserRateLimitInput): Promise<RateLimitResult> {
  const now = input.now ?? new Date();
  if (isOperationalRateLimitDisabled()) {
    return unlimitedResult(now);
  }
  const userResult = await limit(
    `${input.scope}:user:${input.userId}`,
    input.userMax,
    input.windowSec,
    now,
  );
  if (!userResult.ok) {
    return { ok: false, remaining: 0, resetAt: userResult.resetAt };
  }

  const ipResult = await limit(
    `${input.scope}:ip:${input.ip}`,
    input.ipMax,
    input.windowSec,
    now,
  );

  if (!ipResult.ok) {
    return { ok: false, remaining: 0, resetAt: ipResult.resetAt };
  }

  return {
    ok: true,
    remaining: Math.min(userResult.remaining, ipResult.remaining),
    resetAt: new Date(Math.min(userResult.resetAt.getTime(), ipResult.resetAt.getTime())),
  };
}
