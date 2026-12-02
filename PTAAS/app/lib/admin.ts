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
import { getSession, type AuthenticatedSession } from './auth.ts';

export class NotAdminError extends Error {
  readonly status = 403;
  constructor(message = 'Forbidden: operador do sistema') {
    super(message);
    this.name = 'NotAdminError';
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
  return data;
}

export interface CreditAdjustment {
  readonly orgId: string;
  /** Positivo concede, negativo estorna. Zero não é ajuste. */
  readonly delta: number;
  readonly reason: string;
}

/**
 * Concede ou estorna crédito, com motivo, na transação do tenant.
 * O saldo nunca fica negativo: o UPDATE condicional recusa e a transação rola.
 */
export async function adjustCredits(
  actor: { userId: string },
  adj: CreditAdjustment,
): Promise<{ balance: number }> {
  if (!Number.isInteger(adj.delta) || adj.delta === 0) {
    throw new Error('delta tem de ser inteiro e diferente de zero');
  }
  const reason = adj.reason.trim();
  if (reason.length < 3) throw new Error('motivo obrigatório (mínimo 3 caracteres)');

  return withTenant(adj.orgId, async (tx) => {
    const updated = await tx.execute(sql`
      UPDATE credit_wallets
         SET balance = balance + ${adj.delta}, updated_at = now()
       WHERE org_id = ${adj.orgId}::uuid AND balance + ${adj.delta} >= 0
      RETURNING balance`);

    const row = updated.rows[0] as { balance: number } | undefined;
    if (!row) {
      const current = await tx.execute(sql`
        SELECT balance FROM credit_wallets WHERE org_id = ${adj.orgId}::uuid`);
      const bal = current.rows[0] as { balance: number } | undefined;
      if (!bal) throw new Error('organização sem carteira');
      throw new Error(`saldo insuficiente para estornar: saldo ${bal.balance}, delta ${adj.delta}`);
    }

    const balance = Number(row.balance);
    await tx.execute(sql`
      INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
      VALUES (${adj.orgId}::uuid, 'adjustment', ${adj.delta}, ${balance}, ${reason})`);

    await append(
      {
        orgId: adj.orgId,
        actorId: actor.userId,
        action: 'credit.adjust',
        payload: { delta: adj.delta, reason, balance },
      },
      tx,
    );

    return { balance };
  });
}
