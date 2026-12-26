/**
 * Painel de admin: o único caminho de leitura cross-org e o ajuste de crédito.
 *
 * A visão passa por `admin_overview()` (SECURITY DEFINER, 0007) porque o RLS
 * FORCE prende toda leitura a app_org_id(). O crédito, ao contrário, é a
 * transação normal de UMA org: withTenant + UPDATE atômico, como em
 * lib/credits.ts — o admin não ganha um atalho que possa furar o saldo.
 *
 * Negar por padrão: sem sessão ou sem users.is_admin, nada aqui responde.
 */
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';
import { append } from './audit.ts';
import { settledCredits24h } from './credits.ts';
import { IdempotencyConflictError } from './idempotency.ts';
import { getSession, type AuthenticatedSession, type RequestAuth } from './auth.ts';

export class NotAdminError extends Error {
  readonly status = 403;
  constructor(message = 'Forbidden: operador do sistema') {
    super(message);
    this.name = 'NotAdminError';
  }
}

/** A org não existe (o INSERT da carteira violou a FK de orgs). */
export class OrgNotFoundError extends Error {
  constructor(message = 'organização não existe') {
    super(message);
    this.name = 'OrgNotFoundError';
  }
}

/** O delta estourou o int4 de credit_wallets.balance (Postgres 22003). */
export class CreditRangeError extends Error {
  readonly delta: number;
  constructor(delta: number) {
    super(`ajuste fora do alcance do saldo: ${delta} créditos`);
    this.name = 'CreditRangeError';
    this.delta = delta;
  }
}

/** Estorno maior que o saldo. A mensagem é montada aqui — nunca vem do banco. */
export class InsufficientBalanceError extends Error {
  readonly balance: number;
  readonly delta: number;
  constructor(balance: number, delta: number) {
    super(`saldo insuficiente para estornar: saldo ${balance}, delta ${delta}`);
    this.name = 'InsufficientBalanceError';
    this.balance = balance;
    this.delta = delta;
  }
}

/** O bit de papel global é do usuário, não da org. */
export async function isAdminUser(userId: string): Promise<boolean> {
  const res = await pool.query('SELECT is_admin FROM users WHERE id = $1', [userId]);
  return res.rows[0]?.is_admin === true;
}

/** Sessão de quem opera o sistema, ou null. */
export async function currentAdmin(): Promise<AuthenticatedSession | null> {
  const session = await getSession();
  if (!session) return null;
  return (await isAdminUser(session.userId)) ? session : null;
}

/**
 * Gate das rotas /api/admin. Só sessão: a API key é credencial de UMA org (CI,
 * automação) e não carrega o papel global do usuário que a criou — vazada, ela
 * abriria a visão cross-org e o ajuste de crédito sem CSRF.
 */
export async function isAdminRequest(auth: RequestAuth): Promise<boolean> {
  return auth.via === 'session' && (await isAdminUser(auth.userId));
}

export async function requireAdmin(): Promise<AuthenticatedSession> {
  const admin = await currentAdmin();
  if (!admin) throw new NotAdminError();
  return admin;
}

export interface AdminOverview {
  generatedAt: string;
  orgs: number;
  users: number;
  runsByState: Record<string, number>;
  runs24h: number;
  oldestPendingSeconds: number;
  creditsSettled24h: number;
}

/** Agregado do sistema inteiro. Só a função SECURITY DEFINER vê cross-org. */
export async function adminOverview(): Promise<AdminOverview> {
  const res = await pool.query<{ data: AdminOverview }>('SELECT admin_overview() AS data');
  const data = res.rows[0]?.data;
  if (!data) throw new Error('admin_overview() não devolveu nada');
  // admin_overview().creditsSettled24h soma delta de 'settlement', que é sempre 0
  // (0004_credits.sql:158). O valor vem das reservas liquidadas, org a org (RLS FORCE).
  let settled = 0;
  let cursor: { at: string; id: string } | null = null;
  do {
    const page: AdminPage<AdminOrgRow> = await adminOrgs({ limit: ADMIN_PAGE_MAX, cursor });
    for (const org of page.items) {
      settled += await withTenant(org.id, (tx) => settledCredits24h(tx, org.id));
    }
    cursor = page.nextCursor ? decodeCursor(page.nextCursor) : null;
  } while (cursor);
  return { ...data, creditsSettled24h: settled };
}

/** Teto de linhas por página nas listas do painel. */
export const ADMIN_PAGE_MAX = 200;

/**
 * Cursor opaco de paginação keyset: o par (instante, id) da última linha
 * entregue. O instante segue em texto, com microssegundos, como o banco o deu.
 */
export function encodeCursor(at: string, id: string): string {
  return Buffer.from(`${at}|${id}`, 'utf8').toString('base64url');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** null = cursor inválido (a rota responde 400). */
export function decodeCursor(cursor: string): { at: string; id: string } | null {
  const raw = Buffer.from(cursor, 'base64url').toString('utf8');
  const sep = raw.lastIndexOf('|');
  if (sep <= 0) return null;
  const at = raw.slice(0, sep);
  const id = raw.slice(sep + 1);
  if (!UUID_RE.test(id) || Number.isNaN(Date.parse(at))) return null;
  return { at, id };
}

export interface AdminPage<T> {
  items: T[];
  nextCursor: string | null;
}

export interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  balance: number;
  runs30d: number;
  lastRun: { at: string; state: string } | null;
  createdAt: string;
}

export interface AdminRunRow {
  id: string;
  orgId: string;
  orgName: string;
  assetId: string;
  target: string;
  state: string;
  profile: string;
  startedAt: string;
  ageSeconds: number;
  authorizationId: string | null;
}

/** Pede limit+1 à função: a linha a mais só diz se há página seguinte. */
function toPage<T>(rows: T[], limit: number, keyOf: (row: T) => [string, string]): AdminPage<T> {
  if (rows.length <= limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, limit);
  const [at, id] = keyOf(items[items.length - 1] as T);
  return { items, nextCursor: encodeCursor(at, id) };
}

/** Orgs, das mais novas para as mais antigas. Só admin_orgs() vê cross-org. */
export async function adminOrgs(opts: {
  limit: number;
  cursor?: { at: string; id: string } | null;
}): Promise<AdminPage<AdminOrgRow>> {
  const res = await pool.query<{ data: AdminOrgRow[] }>(
    'SELECT admin_orgs($1, $2::timestamptz, $3::uuid) AS data',
    [opts.limit + 1, opts.cursor?.at ?? null, opts.cursor?.id ?? null],
  );
  return toPage(res.rows[0]?.data ?? [], opts.limit, (o) => [o.createdAt, o.id]);
}

/** Fila (pending/running), de quem espera há mais tempo. Só admin_runs() vê cross-org. */
export async function adminRuns(opts: {
  limit: number;
  orgId?: string | null;
  cursor?: { at: string; id: string } | null;
}): Promise<AdminPage<AdminRunRow>> {
  const res = await pool.query<{ data: AdminRunRow[] }>(
    'SELECT admin_runs($1, $2::uuid, $3::timestamptz, $4::uuid) AS data',
    [opts.limit + 1, opts.orgId ?? null, opts.cursor?.at ?? null, opts.cursor?.id ?? null],
  );
  return toPage(res.rows[0]?.data ?? [], opts.limit, (r) => [r.startedAt, r.id]);
}

export interface AdminOrgMember {
  id: string;
  email: string;
  role: string;
  createdAt: string;
}

export interface AdminOrgAsset {
  id: string;
  kind: string;
  value: string;
  verifiedAt: string | null;
  verifiedChannel: string | null;
  verificationExpiresAt: string | null;
  createdAt: string;
  authorization: {
    windowFrom: string;
    windowTo: string;
    revokedAt: string | null;
    maxRps: number;
  } | null;
}

export interface AdminOrgRunSummary {
  id: string;
  assetId: string;
  target: string;
  state: string;
  profile: string;
  mode: string;
  startedAt: string;
  finishedAt: string | null;
  findingsCount: number;
}

export interface AdminOrgCreditTx {
  id: string;
  kind: string;
  delta: number;
  balanceAfter: number;
  reference: string | null;
  createdAt: string;
}

export interface AdminOrgAuditEntry {
  id: string;
  action: string;
  actorEmail: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface AdminOrgFindingsSummary {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
  total: number;
}

export interface AdminOrgDetail {
  org: {
    id: string;
    name: string;
    slug: string;
    createdAt: string;
  };
  wallet: {
    balance: number;
    updatedAt: string | null;
  };
  members: AdminOrgMember[];
  assets: AdminOrgAsset[];
  runs: AdminOrgRunSummary[];
  findingsSummary: AdminOrgFindingsSummary;
  creditTransactions: AdminOrgCreditTx[];
  auditEntries: AdminOrgAuditEntry[];
}

function toIsoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date(0).toISOString();
}

function toIsoOrNull(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return null;
}

/**
 * Ficha CRM completa de UMA organização. Usa withTenant(orgId) — mesma
 * garantia de RLS FORCE do resto do app, zero migrations novas.
 */
export async function adminOrgDetail(orgId: string): Promise<AdminOrgDetail | null> {
  return withTenant(orgId, async (tx) => {
    const orgRes = await tx.execute(sql`
      SELECT id, name, slug, created_at
        FROM orgs
       WHERE id = ${orgId}::uuid
       LIMIT 1`);
    const orgRow = orgRes.rows[0] as
      | { id: string; name: string; slug: string; created_at: Date | string }
      | undefined;
    if (!orgRow) return null;

    const [
      walletRes,
      membersRes,
      assetsRes,
      runsRes,
      findingsRes,
      txRes,
      auditRes,
    ] = await Promise.all([
      tx.execute(sql`
        SELECT balance, updated_at
          FROM credit_wallets
         WHERE org_id = ${orgId}::uuid
         LIMIT 1`),
      tx.execute(sql`
        SELECT id, email::text AS email, role, created_at
          FROM users
         WHERE org_id = ${orgId}::uuid
         ORDER BY created_at ASC
         LIMIT 100`),
      tx.execute(sql`
        SELECT a.id, a.kind, a.value, a.verified_at, a.verified_channel,
               a.verification_expires_at, a.created_at,
               auth.window_from AS auth_from,
               auth.window_to AS auth_to,
               auth.revoked_at AS auth_revoked_at,
               auth.max_rps AS auth_max_rps
          FROM assets a
          LEFT JOIN LATERAL (
            SELECT z.window_from, z.window_to, z.revoked_at, z.max_rps
              FROM authorizations z
             WHERE z.asset_id = a.id AND z.org_id = a.org_id
             ORDER BY z.created_at DESC
             LIMIT 1
          ) auth ON true
         WHERE a.org_id = ${orgId}::uuid
         ORDER BY a.created_at DESC
         LIMIT 100`),
      tx.execute(sql`
        SELECT r.id, r.asset_id, a.value AS target, r.state, r.profile, r.mode,
               r.started_at, r.finished_at,
               (SELECT count(*)::int FROM findings f WHERE f.run_id = r.id AND f.org_id = r.org_id) AS findings_count
          FROM runs r
          JOIN assets a ON a.id = r.asset_id AND a.org_id = r.org_id
         WHERE r.org_id = ${orgId}::uuid
         ORDER BY r.started_at DESC, r.id DESC
         LIMIT 15`),
      tx.execute(sql`
        SELECT lower(severity) AS sev, count(*)::int AS cnt
          FROM findings
         WHERE org_id = ${orgId}::uuid
         GROUP BY lower(severity)`),
      tx.execute(sql`
        SELECT id, kind, delta, balance_after, reference, created_at
          FROM credit_transactions
         WHERE org_id = ${orgId}::uuid
         ORDER BY created_at DESC, id DESC
         LIMIT 20`),
      tx.execute(sql`
        SELECT l.id::text AS id, l.action, u.email::text AS actor_email, l.payload, l.created_at
          FROM audit_log l
          LEFT JOIN users u ON u.id = l.actor_id
         WHERE l.org_id = ${orgId}::uuid
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT 15`),
    ]);

    const walletRow = walletRes.rows[0] as
      | { balance: number; updated_at: Date | string }
      | undefined;

    const findingsSummary: AdminOrgFindingsSummary = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
      total: 0,
    };
    for (const raw of findingsRes.rows as { sev: string; cnt: number }[]) {
      const cnt = Number(raw.cnt) || 0;
      findingsSummary.total += cnt;
      if (raw.sev === 'critical') findingsSummary.critical += cnt;
      else if (raw.sev === 'high') findingsSummary.high += cnt;
      else if (raw.sev === 'medium') findingsSummary.medium += cnt;
      else if (raw.sev === 'low') findingsSummary.low += cnt;
      else findingsSummary.info += cnt;
    }

    return {
      org: {
        id: orgRow.id,
        name: orgRow.name,
        slug: orgRow.slug,
        createdAt: toIsoString(orgRow.created_at),
      },
      wallet: {
        balance: walletRow ? Number(walletRow.balance) : 0,
        updatedAt: walletRow ? toIsoOrNull(walletRow.updated_at) : null,
      },
      members: (membersRes.rows as { id: string; email: string; role: string; created_at: Date | string }[]).map((m) => ({
        id: m.id,
        email: m.email,
        role: m.role,
        createdAt: toIsoString(m.created_at),
      })),
      assets: (
        assetsRes.rows as {
          id: string;
          kind: string;
          value: string;
          verified_at: Date | string | null;
          verified_channel: string | null;
          verification_expires_at: Date | string | null;
          created_at: Date | string;
          auth_from: Date | string | null;
          auth_to: Date | string | null;
          auth_revoked_at: Date | string | null;
          auth_max_rps: number | null;
        }[]
      ).map((a) => ({
        id: a.id,
        kind: a.kind,
        value: a.value,
        verifiedAt: toIsoOrNull(a.verified_at),
        verifiedChannel: a.verified_channel,
        verificationExpiresAt: toIsoOrNull(a.verification_expires_at),
        createdAt: toIsoString(a.created_at),
        authorization:
          a.auth_from && a.auth_to
            ? {
                windowFrom: toIsoString(a.auth_from),
                windowTo: toIsoString(a.auth_to),
                revokedAt: toIsoOrNull(a.auth_revoked_at),
                maxRps: Number(a.auth_max_rps ?? 5),
              }
            : null,
      })),
      runs: (
        runsRes.rows as {
          id: string;
          asset_id: string;
          target: string;
          state: string;
          profile: string;
          mode: string;
          started_at: Date | string;
          finished_at: Date | string | null;
          findings_count: number;
        }[]
      ).map((r) => ({
        id: r.id,
        assetId: r.asset_id,
        target: r.target,
        state: r.state,
        profile: r.profile,
        mode: r.mode,
        startedAt: toIsoString(r.started_at),
        finishedAt: toIsoOrNull(r.finished_at),
        findingsCount: Number(r.findings_count) || 0,
      })),
      findingsSummary,
      creditTransactions: (
        txRes.rows as {
          id: string;
          kind: string;
          delta: number;
          balance_after: number;
          reference: string | null;
          created_at: Date | string;
        }[]
      ).map((t) => ({
        id: t.id,
        kind: t.kind,
        delta: Number(t.delta),
        balanceAfter: Number(t.balance_after),
        reference: t.reference,
        createdAt: toIsoString(t.created_at),
      })),
      auditEntries: (
        auditRes.rows as {
          id: string;
          action: string;
          actor_email: string | null;
          payload: Record<string, unknown> | null;
          created_at: Date | string;
        }[]
      ).map((e) => ({
        id: e.id,
        action: e.action,
        actorEmail: e.actor_email,
        payload: e.payload && typeof e.payload === 'object' ? e.payload : {},
        createdAt: toIsoString(e.created_at),
      })),
    };
  });
}

export interface CreditAdjustment {
  readonly orgId: string;
  /** Positivo concede, negativo estorna. Zero não é ajuste. */
  readonly delta: number;
  readonly reason: string;
  /** Idempotency-Key do pedido: mesma chave + mesmo corpo repete o resultado sem nova linha. */
  readonly idempotencyKey?: string;
}

export interface CreditAdjustmentResult {
  balance: number;
  /** true = a chave já tinha sido usada com o mesmo corpo; nada foi gravado agora. */
  replayed: boolean;
}

/**
 * Concede ou estorna crédito, com motivo, na transação do tenant.
 * O saldo nunca fica negativo: o UPDATE condicional recusa e a transação rola.
 */
export async function adjustCredits(
  actor: { userId: string },
  adj: CreditAdjustment,
): Promise<CreditAdjustmentResult> {
  if (!Number.isInteger(adj.delta) || adj.delta === 0) {
    throw new Error('delta tem de ser inteiro e diferente de zero');
  }
  const reason = adj.reason.trim();
  if (reason.length < 3) throw new Error('motivo obrigatório (mínimo 3 caracteres)');

  const key = adj.idempotencyKey ?? null;

  return withTenant(adj.orgId, async (tx) => {
    if (key) {
      // Serializa pedidos concorrentes com a mesma chave.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`credit-adjust:${adj.orgId}:${key}`}))`,
      );
      const prior = await tx.execute(sql`
        SELECT delta, reference, balance_after FROM credit_transactions
         WHERE org_id = ${adj.orgId}::uuid AND idempotency_key = ${key}`);
      const row = prior.rows[0] as
        | { delta: number; reference: string | null; balance_after: number }
        | undefined;
      if (row) {
        if (Number(row.delta) !== adj.delta || row.reference !== reason) {
          throw new IdempotencyConflictError();
        }
        return { balance: Number(row.balance_after), replayed: true };
      }
    }

    // Carteiras nascem no cadastro (register) e no backfill 0016; org criada
    // por outro caminho ainda precisa de uma antes da primeira concessão.
    try {
      await tx.execute(sql`
        INSERT INTO credit_wallets (org_id) VALUES (${adj.orgId}::uuid)
        ON CONFLICT (org_id) DO NOTHING`);
    } catch (err) {
      // drizzle 0.45 embrulha o erro do pg em DrizzleQueryError; o código fica na causa.
      const e = err as { code?: string; cause?: { code?: string } };
      if ((e.code ?? e.cause?.code) === '23503') throw new OrgNotFoundError();
      throw err;
    }

    let updated: { rows: unknown[] };
    try {
      updated = await tx.execute(sql`
        UPDATE credit_wallets
           SET balance = balance + ${adj.delta}, updated_at = now()
         WHERE org_id = ${adj.orgId}::uuid AND balance + ${adj.delta} >= 0
        RETURNING balance`);
    } catch (err) {
      // drizzle embrulha o erro do pg: o código fica na causa.
      const e = err as { code?: string; cause?: { code?: string } };
      if ((e.code ?? e.cause?.code) === '22003') throw new CreditRangeError(adj.delta);
      throw err;
    }

    const row = updated.rows[0] as { balance: number } | undefined;
    if (!row) {
      const current = await tx.execute(sql`
        SELECT balance FROM credit_wallets WHERE org_id = ${adj.orgId}::uuid`);
      const bal = current.rows[0] as { balance: number };
      throw new InsufficientBalanceError(Number(bal.balance), adj.delta);
    }

    const balance = Number(row.balance);
    const inserted = await tx.execute(sql`
      INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference, idempotency_key)
      VALUES (${adj.orgId}::uuid, 'adjustment', ${adj.delta}, ${balance}, ${reason}, ${key})
      ON CONFLICT (org_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
      RETURNING id`);
    if (inserted.rows.length === 0) {
      // Só acontece se outra transação gravou a chave entre o SELECT e aqui; rola o saldo.
      throw new IdempotencyConflictError();
    }

    await append(
      {
        orgId: adj.orgId,
        actorId: actor.userId,
        action: 'credit.adjust',
        payload: {
          delta: adj.delta,
          reason,
          balance,
          ...(key ? { idempotencyKey: key } : {}),
        },
      },
      tx,
    );

    return { balance, replayed: false };
  });
}
