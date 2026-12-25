/**
 * Leitura da carteira para a UI de créditos (F2-UI) — MESMA FORMA do contrato
 * GET /api/credits (app/api/credits/route.ts): balance, últimas 50 transações
 * e pacotes ativos. Leitura pura; mutações vivem em lib/credits.ts.
 */
import { asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant, type DbTransaction } from '@/db/client';
import { creditCosts, creditPackages, creditTransactions } from '@/db/schema';

export interface CreditTransactionRow {
  id: string;
  kind: string;
  delta: number;
  balanceAfter: number;
  reference: string | null;
  createdAt: string;
}

export interface CreditPackageRow {
  code: string;
  name: string;
  priceCents: number;
  credits: number;
  bonusCredits: number;
  kind: 'plan' | 'pack';
}

export interface CreditCostRow {
  key: string;
  credits: number;
}

export interface CreditSummary {
  balance: number;
  transactions: CreditTransactionRow[];
  packages: CreditPackageRow[];
  /** Custo vivo dos perfis de varredura (config `credit_costs`). */
  costs: CreditCostRow[];
}

async function readBalance(tx: DbTransaction, orgId: string): Promise<number> {
  const res = await tx.execute(
    sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`,
  );
  const wallet = res.rows[0] as { balance: number } | undefined;
  return wallet?.balance ?? 0;
}

/** Só o saldo — para o atalho da carteira no menu, sem extrato nem catálogo. */
export function getCreditBalance(orgId: string): Promise<number> {
  return withTenant(orgId, (tx) => readBalance(tx, orgId));
}

export async function getCreditSummary(orgId: string): Promise<CreditSummary> {
  return withTenant(orgId, async (tx) => {
  // Sem carteira (org nunca comprou): saldo 0, não erro.
  const balance = await readBalance(tx, orgId);

  const transactions = await tx
    .select({
      id: creditTransactions.id,
      kind: creditTransactions.kind,
      delta: creditTransactions.delta,
      balanceAfter: creditTransactions.balanceAfter,
      reference: creditTransactions.reference,
      createdAt: creditTransactions.createdAt,
    })
    .from(creditTransactions)
    .where(eq(creditTransactions.orgId, orgId))
    .orderBy(desc(creditTransactions.createdAt))
    .limit(50);

  // Global por desenho (sem RLS): o catálogo é o mesmo para todas as orgs.
  const packages = await tx
    .select({
      code: creditPackages.code,
      name: creditPackages.name,
      priceCents: creditPackages.priceCents,
      credits: creditPackages.credits,
      bonusCredits: creditPackages.bonusCredits,
      kind: creditPackages.kind,
    })
    .from(creditPackages)
    .where(eq(creditPackages.active, true))
    .orderBy(asc(creditPackages.sort));

  // Config viva e global: o preço do perfil não fica hardcoded na UI.
  const costs = await tx
    .select({ key: creditCosts.key, credits: creditCosts.credits })
    .from(creditCosts)
    .where(inArray(creditCosts.key, ['run.quick', 'run.standard', 'run.deep']));

  return {
    balance,
    transactions: transactions.map((tx_) => ({
      id: tx_.id,
      kind: tx_.kind,
      delta: tx_.delta,
      balanceAfter: tx_.balanceAfter,
      reference: tx_.reference,
      createdAt: tx_.createdAt.toISOString(),
    })),
    packages: packages.map((pkg) => ({
      ...pkg,
      kind: pkg.kind === 'plan' ? 'plan' : 'pack',
    })),
    costs,
  };
  });
}
