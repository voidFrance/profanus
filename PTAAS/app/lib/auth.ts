import crypto from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import { resolveClientIpFromHeaders } from './client-ip.ts';
import type { db as dbType, DbTransaction } from '../db/client';

export const SESSION_COOKIE_NAME = '__Host-sess';
export const IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
/** Uma sessão só reescreve last_seen se estiver mais velha que isto (evita UPDATE por pedido). */
export const SESSION_TOUCH_MS = 60 * 1000;

const ARGON2_OPTIONS = {
  algorithm: 2, // Algorithm.Argon2id
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export interface SessionCookieOptions {
  httpOnly: true;
  secure: true;
  sameSite: 'lax';
  path: '/';
  expires?: Date;
}

export function buildSessionCookieOptions(expires?: Date): SessionCookieOptions {
  const opts: SessionCookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
  };
  if (expires) {
    opts.expires = expires;
  }
  return opts;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify(passwordHash, password);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashSessionToken(token: string): Buffer {
  return crypto.createHash('sha256').update(token).digest();
}

export interface SessionRecord {
  expiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt: Date | null;
  lastSeen?: Date | null;
}

/**
 * IP do cliente a partir dos cabeçalhos do proxy.
 * X-Real-IP é do proxy (Caddy: header_up X-Real-IP {remote_host}). Sem ele, o ÚLTIMO salto de
 * X-Forwarded-For é o que o nosso proxy acrescentou — o primeiro é escrito pelo cliente e serve
 * para falsificar o limite por IP rodando o cabeçalho.
 */
export function resolveClientIp(request: Request): string {
  return resolveClientIpFromHeaders(request.headers);
}

export function isSessionValid(session: SessionRecord, now: Date = new Date()): boolean {
  if (session.revokedAt !== null) return false;
  if (session.expiresAt.getTime() <= now.getTime()) return false;
  if (session.absoluteExpiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export interface AuthenticatedSession {
  sessionId: string;
  userId: string;
  orgId: string;
  email: string;
  role: string;
  orgName: string;
  orgSlug: string;
}

export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

export async function createSession(
  userId: string,
  meta: { ip?: string | null; ua?: string | null } = {},
  executor?: DbTransaction | typeof dbType,
): Promise<{ token: string; expiresAt: Date; absoluteExpiresAt: Date }> {
  const { db } = await import('../db/client');
  const { sessions } = await import('../db/schema');
  const exec = executor ?? db;
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + IDLE_TTL_MS);
  const absoluteExpiresAt = new Date(now.getTime() + ABSOLUTE_TTL_MS);

  await exec.insert(sessions).values({
    userId,
    tokenHash,
    lastSeen: now,
    expiresAt,
    absoluteExpiresAt,
    ip: meta.ip ?? null,
    ua: meta.ua ?? null,
  });

  return { token, expiresAt, absoluteExpiresAt };
}

export async function revokeSessionByToken(
  token: string,
  executor?: DbTransaction | typeof dbType,
): Promise<void> {
  const { db } = await import('../db/client');
  const { sessions } = await import('../db/schema');
  const exec = executor ?? db;
  const tokenHash = hashSessionToken(token);
  await exec
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
}

export async function rotateSession(
  previousToken: string | undefined,
  userId: string,
  meta: { ip?: string | null; ua?: string | null } = {},
): Promise<{ token: string; expiresAt: Date; absoluteExpiresAt: Date }> {
  const { db } = await import('../db/client');
  return db.transaction(async (tx) => {
    if (previousToken) {
      await revokeSessionByToken(previousToken, tx);
    }
    return createSession(userId, meta, tx);
  });
}

/**
 * Política: uma sessão viva por usuário. Chamado no login depois de criar a
 * nova — é o que impede que um token roubado sobreviva a "entrar de novo"
 * (achado A2 do pentest de 02/12/2026).
 */
export async function revokeOtherSessions(
  userId: string,
  keepToken: string,
  executor?: DbTransaction | typeof dbType,
): Promise<number> {
  const { db } = await import('../db/client');
  const { sessions } = await import('../db/schema');
  const exec = executor ?? db;
  const revoked = await exec
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(sessions.userId, userId),
        isNull(sessions.revokedAt),
        ne(sessions.tokenHash, hashSessionToken(keepToken)),
      ),
    )
    .returning({ id: sessions.id });
  return revoked.length;
}

/**
 * Logout: encerra TODAS as sessões vivas do dono do token, não só a corrente.
 * É o "sair de todos" — o mesmo achado A2, do lado do logout.
 */
export async function revokeAllSessionsForToken(
  token: string,
  executor?: DbTransaction | typeof dbType,
): Promise<number> {
  const { db } = await import('../db/client');
  const { sessions } = await import('../db/schema');
  const exec = executor ?? db;
  const now = new Date();
  const [row] = await exec
    .select({ userId: sessions.userId })
    .from(sessions)
    .where(
      and(
        eq(sessions.tokenHash, hashSessionToken(token)),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, now),
        gt(sessions.absoluteExpiresAt, now),
      ),
    )
    .limit(1);
  if (!row) return 0;
  const revoked = await exec
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, row.userId), isNull(sessions.revokedAt)))
    .returning({ id: sessions.id });
  return revoked.length;
}

export interface SessionLookupRow extends AuthenticatedSession, SessionRecord {}

export interface SessionResolverDeps {
  findByTokenHash: (tokenHash: Buffer, now: Date) => Promise<SessionLookupRow | null>;
  touchSession: (sessionId: string, lastSeen: Date, nextIdleExpiry: Date) => Promise<void>;
}

export async function resolveSessionToken(
  token: string | undefined,
  deps: SessionResolverDeps,
  now: Date = new Date(),
): Promise<AuthenticatedSession | null> {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const row = await deps.findByTokenHash(tokenHash, now);
  if (!row || !isSessionValid(row, now)) {
    return null;
  }

  const lastSeen = row.lastSeen ? row.lastSeen.getTime() : 0;
  if (now.getTime() - lastSeen >= SESSION_TOUCH_MS) {
    const nextIdleExpiry = new Date(
      Math.min(now.getTime() + IDLE_TTL_MS, row.absoluteExpiresAt.getTime()),
    );
    await deps.touchSession(row.sessionId, now, nextIdleExpiry);
  }

  return {
    sessionId: row.sessionId,
    userId: row.userId,
    orgId: row.orgId,
    email: row.email,
    role: row.role,
    orgName: row.orgName,
    orgSlug: row.orgSlug,
  };
}

async function loadSessionByToken(
  token: string | undefined,
): Promise<AuthenticatedSession | null> {
  const { db, pool } = await import('../db/client');
  const { sessions } = await import('../db/schema');

  return resolveSessionToken(token, {
    findByTokenHash: async (tokenHash, now) => {
      const res = await pool.query<{
        session_id: string;
        user_id: string;
        org_id: string;
        email: string;
        role: string;
        org_name: string;
        org_slug: string;
        expires_at: Date;
        absolute_expires_at: Date;
        revoked_at: Date | null;
        last_seen: Date | null;
      }>('SELECT * FROM auth_lookup_session($1::bytea, $2::timestamptz)', [tokenHash, now]);
      const r = res.rows[0];
      if (!r) return null;
      return {
        sessionId: r.session_id,
        userId: r.user_id,
        orgId: r.org_id,
        email: r.email,
        role: r.role,
        orgName: r.org_name,
        orgSlug: r.org_slug,
        expiresAt: new Date(r.expires_at),
        absoluteExpiresAt: new Date(r.absolute_expires_at),
        revokedAt: r.revoked_at ? new Date(r.revoked_at) : null,
        lastSeen: r.last_seen ? new Date(r.last_seen) : null,
      };
    },
    touchSession: async (sessionId, lastSeen, expiresAt) => {
      await db
        .update(sessions)
        .set({ lastSeen, expiresAt })
        .where(eq(sessions.id, sessionId));
    },
  });
}

function readCookie(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export async function getSession(): Promise<AuthenticatedSession | null> {
  const { cookies } = await import('next/headers');
  const cookieStore = await cookies();
  return loadSessionByToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

export async function getSessionFromRequest(
  request: Request,
): Promise<AuthenticatedSession | null> {
  const token = readCookie(request.headers.get('cookie'), SESSION_COOKIE_NAME);
  return loadSessionByToken(token);
}

export async function requireOrg(
  sessionLoader: () => Promise<AuthenticatedSession | null> = getSession,
): Promise<{ userId: string; orgId: string }> {
  const session = await sessionLoader();
  if (!session) {
    throw new UnauthorizedError();
  }
  return { userId: session.userId, orgId: session.orgId };
}

// ---------------------------------------------------------------------------
// Chaves de API (hash em repouso, prefixo público, rotação e revogação)
// ---------------------------------------------------------------------------

export const API_KEY_TOKEN_PREFIX = 'pf_';
/** `pf_<12 hex>_<43 base64url>` — 256 bits de segredo, prefixo público de 12 hex. */
const API_KEY_PATTERN = /^(pf_[0-9a-f]{12})_([A-Za-z0-9_-]{43})$/;
export const API_KEY_LAST_USED_TOUCH_MS = 60 * 1000;

export class ForbiddenError extends Error {
  readonly status = 403;
  constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export interface GeneratedApiKey {
  /** Token completo — só existe em memória, devolvido uma única vez ao cliente. */
  token: string;
  /** Prefixo público, guardado em claro para lookup e suporte. */
  prefix: string;
  /** sha256(token) — o que fica em repouso. */
  hash: Buffer;
}

export function generateApiKey(): GeneratedApiKey {
  const prefix = `${API_KEY_TOKEN_PREFIX}${crypto.randomBytes(6).toString('hex')}`;
  const secret = crypto.randomBytes(32).toString('base64url');
  const token = `${prefix}_${secret}`;
  return { token, prefix, hash: hashApiKeyToken(token) };
}

export function hashApiKeyToken(token: string): Buffer {
  return crypto.createHash('sha256').update(token).digest();
}

export function parseApiKeyToken(
  token: string,
): { prefix: string; secret: string } | null {
  const match = API_KEY_PATTERN.exec(token.trim());
  if (!match?.[1] || !match[2]) return null;
  return { prefix: match[1], secret: match[2] };
}

export interface ApiKeyRecord {
  expiresAt: Date | null;
  revokedAt: Date | null;
}

export function isApiKeyActive(record: ApiKeyRecord, now: Date = new Date()): boolean {
  if (record.revokedAt !== null) return false;
  if (record.expiresAt !== null && record.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export interface AuthenticatedApiKey {
  keyId: string;
  orgId: string;
  userId: string | null;
  name: string;
  scopes: string[];
  lastUsedAt: Date | null;
}

export async function resolveApiKeyToken(
  token: string,
  now: Date = new Date(),
): Promise<AuthenticatedApiKey | null> {
  const parsed = parseApiKeyToken(token);
  if (!parsed) return null;

  const { pool, withTenant } = await import('../db/client');
  const { apiKeys } = await import('../db/schema');
  const tokenHash = hashApiKeyToken(token);

  const res = await pool.query<{
    key_id: string;
    org_id: string;
    user_id: string | null;
    name: string;
    prefix: string;
    scopes: string[];
    expires_at: Date | null;
    revoked_at: Date | null;
    last_used_at: Date | null;
  }>('SELECT * FROM auth_lookup_api_key($1::bytea, $2::timestamptz)', [tokenHash, now]);

  const found = res.rows[0];
  const row = found
    ? {
        keyId: found.key_id,
        orgId: found.org_id,
        userId: found.user_id,
        name: found.name,
        prefix: found.prefix,
        scopes: found.scopes,
        expiresAt: found.expires_at ? new Date(found.expires_at) : null,
        revokedAt: found.revoked_at ? new Date(found.revoked_at) : null,
        lastUsedAt: found.last_used_at ? new Date(found.last_used_at) : null,
      }
    : undefined;
  if (!row || row.prefix !== parsed.prefix || !isApiKeyActive(row, now)) {
    return null;
  }

  // last_used_at é escrito sob RLS de tenant; throttled para não gerar uma tx por pedido.
  if (!row.lastUsedAt || now.getTime() - row.lastUsedAt.getTime() >= API_KEY_LAST_USED_TOUCH_MS) {
    await withTenant(row.orgId, async (tx) => {
      await tx.update(apiKeys).set({ lastUsedAt: now }).where(eq(apiKeys.id, row.keyId));
    }).catch(() => {
      // Falha de telemetria não invalida a chave já verificada.
    });
  }

  return {
    keyId: row.keyId,
    orgId: row.orgId,
    userId: row.userId,
    name: row.name,
    scopes: row.scopes,
    lastUsedAt: row.lastUsedAt,
  };
}

export type AuthVia = 'session' | 'api_key';

export interface RequestAuth {
  userId: string;
  orgId: string;
  via: AuthVia;
  keyId?: string;
  scopes?: string[];
  /** Utilizador real para o audit_log (FK); null quando a chave não tem dono. */
  actorId: string | null;
}

export function hasScope(scopes: string[] | undefined, required: 'read' | 'write'): boolean {
  if (!scopes) return true;
  if (scopes.includes('*') || scopes.includes('admin')) return true;
  return scopes.includes(required);
}

export async function authenticateRequest(request: Request): Promise<RequestAuth | null> {
  const authorization = request.headers.get('authorization');
  if (authorization) {
    const match = /^Bearer\s+(\S+)$/i.exec(authorization.trim());
    if (!match?.[1]) return null;
    const key = await resolveApiKeyToken(match[1]);
    if (!key) return null;
    return {
      userId: key.userId ?? key.keyId,
      orgId: key.orgId,
      via: 'api_key',
      keyId: key.keyId,
      scopes: key.scopes,
      actorId: key.userId,
    };
  }

  const session = await getSessionFromRequest(request);
  if (!session) return null;
  return {
    userId: session.userId,
    orgId: session.orgId,
    via: 'session',
    actorId: session.userId,
  };
}

export async function requireRequestAuth(
  request: Request,
  options: { scope?: 'read' | 'write' } = {},
): Promise<RequestAuth> {
  const auth = await authenticateRequest(request);
  if (!auth) {
    throw new UnauthorizedError();
  }
  if (options.scope && auth.via === 'api_key' && !hasScope(auth.scopes, options.scope)) {
    throw new ForbiddenError(`API key lacks '${options.scope}' scope`);
  }
  return auth;
}
