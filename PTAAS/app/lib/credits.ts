/**
 * Créditos — pivot de produto aprovado pelo dono (29/11/2026).
 *
 * Divisão de responsabilidade:
 *   - Débito/reserva: AQUI, na transação do POST /api/runs. O UPDATE com
 *     `balance >= custo` é atômico: saldo negativo é impossível sob concorrência.
 *   - Settle/refund: no BANCO, função única `credit_close_run`
 *     (db/migrations/0004_credits.sql) — chamada pelo callback do worker e pela
 *     recuperação de runs órfãos. Não há segunda implementação.
 */
import { sql } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';

/** Saldo menor que o custo do run → 402. */
export class InsufficientCreditsError extends Error {
  readonly required: number;
  readonly balance: number;

  constructor(required: number, balance: number) {
    super('Insufficient credits');
    this.name = 'InsufficientCreditsError';
    this.required = required;
    this.balance = balance;
  }
}

/**
 * Já existe reserva para este run (UNIQUE(run_id) casou) — morre ANTES de
 * debitar. Garante o débito-no-máximo-uma-vez pela reserva, não pela esperança
 * de run.id novo.
 */
export class DuplicateReservationError extends Error {
  readonly runId: string;

  constructor(runId: string) {
    super('Credit reservation already exists for this run');
    this.name = 'DuplicateReservationError';
    this.runId = runId;
  }
}

/** Chave sem preço em `credit_costs` — erro de deploy, não de cliente (500). */
export class UnknownCostKeyError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Unknown credit cost key: ${key}`);
    this.name = 'UnknownCostKeyError';
    this.key = key;
  }
}

export interface CreditReservation {
  cost: number;
  balance: number;
}

/** Lê o preço vivo de uma ação (`run.standard`, `stage.browser`, …) da config. */
export async function costOf(tx: DbTransaction, key: string): Promise<number> {
  const res = await tx.execute(sql`SELECT credits FROM credit_costs WHERE key = ${key}`);
  const row = res.rows[0] as { credits: number } | undefined;
  if (!row || !Number.isInteger(row.credits) || row.credits < 0) {
    throw new UnknownCostKeyError(key);
  }
  return row.credits;
}

/**
 * Reserva o custo do run: grava a reserva (UNIQUE(run_id) — um run debita no
 * máximo uma vez), debita a carteira e grava a linha do ledger. Ordem deliberada
 * (achado 4 do Corvo): a reserva entra ANTES do débito e a colisão de run_id
 * morre aqui — `ON CONFLICT DO NOTHING RETURNING` devolve zero linhas e o erro
 * estoura antes de a carteira ser tocada. Tudo na transação do chamador: se
 * qualquer passo falha, débito e run rolam juntos.
 */
export async function reserveForRun(
  tx: DbTransaction,
  orgId: string,
  runId: string,
  profile: string,
): Promise<CreditReservation> {
  const cost = await costOf(tx, `run.${profile}`);

  const reserved = await tx.execute(sql`
    INSERT INTO credit_reservations (org_id, run_id, amount, state)
    VALUES (${orgId}::uuid, ${runId}::uuid, ${cost}, 'reserved')
    ON CONFLICT (run_id) DO NOTHING
    RETURNING id
  `);
  if (reserved.rows.length === 0) {
    throw new DuplicateReservationError(runId);
  }

  const debited = await tx.execute(sql`
    UPDATE credit_wallets
       SET balance = balance - ${cost}, updated_at = now()
     WHERE org_id = ${orgId}::uuid
       AND balance >= ${cost}
    RETURNING balance
  `);
  const wallet = debited.rows[0] as { balance: number } | undefined;
  if (!wallet) {
    const current = await tx.execute(
      sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`,
    );
    const balance = (current.rows[0] as { balance: number } | undefined)?.balance ?? 0;
    throw new InsufficientCreditsError(cost, balance);
  }

  await tx.execute(sql`
    INSERT INTO credit_transactions (org_id, kind, delta, balance_after, reference)
    VALUES (${orgId}::uuid, 'reservation', ${-cost}, ${wallet.balance}, ${runId}::text)
  `);

  return { cost, balance: wallet.balance };
}

/**
 * Carteira da org, saldo 0, idempotente. Sem linha em credit_transactions (saldo
 * 0 não é movimento) e sem crédito inicial: todo crédito entra por ajuste admin.
 * Deve rodar com `app.org_id` da org já definido na transação (RLS FORCE).
 */
export async function ensureWallet(tx: DbTransaction, orgId: string): Promise<void> {
  await tx.execute(sql`
    INSERT INTO credit_wallets (org_id, balance) VALUES (${orgId}::uuid, 0)
    ON CONFLICT (org_id) DO NOTHING
  `);
}

/**
 * Créditos consumidos (reservas liquidadas) por UMA org nas últimas 24 h.
 * Fonte: credit_reservations.state='settled' + amount. A linha de ledger
 * 'settlement' não serve: credit_close_run grava delta 0 nela
 * (db/migrations/0004_credits.sql:158), o débito real está na linha
 * 'reservation' (lib/credits.ts reserveForRun) e o valor na reserva.
 * Roda dentro de withTenant (RLS FORCE); o filtro por org_id vale também para
 * role que ignora RLS.
 */
export async function settledCredits24h(tx: DbTransaction, orgId: string): Promise<number> {
  const res = await tx.execute(sql`
    SELECT COALESCE(sum(amount), 0)::int AS total
      FROM credit_reservations
     WHERE org_id = ${orgId}::uuid AND state = 'settled' AND settled_at > now() - interval '24 hours'
  `);
  return Number((res.rows[0] as { total: number } | undefined)?.total ?? 0);
}
