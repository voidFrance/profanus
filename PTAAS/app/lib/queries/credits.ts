/**
 * Leitura da carteira para a UI de créditos (F2-UI) — MESMA FORMA do contrato
 * GET /api/credits (app/api/credits/route.ts): balance, últimas 50 transações
 * e pacotes ativos. Leitura pura; mutações vivem em lib/credits.ts.
 */
import { asc, desc, eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { creditPackages, creditTransactions } from '@/db/schema';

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
}

export interface CreditSummary {
  balance: number;
  transactions: CreditTransactionRow[];
  packages: CreditPackageRow[];
}

export async function getCreditSummary(orgId: string): Promise<CreditSummary> {
  return withTenant(orgId, async (tx) => {
  // Sem carteira (org nunca comprou): saldo 0, não erro.
  const walletRes = await tx.execute(
    sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`,
  );
  const wallet = walletRes.rows[0] as { balance: number } | undefined;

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
    })
    .from(creditPackages)
    .where(eq(creditPackages.active, true))
    .orderBy(asc(creditPackages.sort));

  return {
    balance: wallet?.balance ?? 0,
    transactions: transactions.map((tx_) => ({
      id: tx_.id,
      kind: tx_.kind,
      delta: tx_.delta,
      balanceAfter: tx_.balanceAfter,
      reference: tx_.reference,
      createdAt: tx_.createdAt.toISOString(),
    })),
    packages,
  };
  });
}
