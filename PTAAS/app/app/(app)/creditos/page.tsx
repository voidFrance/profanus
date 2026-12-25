import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { CreditTransactionsTable } from "@/app/(app)/_components/credit-ui";
import { PixCheckout } from "@/app/(app)/creditos/_components/pix-checkout";
import { AnimatedCircularProgressBar } from "@/components/vendor/animated-circular-progress-bar";
import { isAbacatePayConfigured } from "@/lib/abacatepay";
import { getSession } from "@/lib/auth";
import { getCreditSummary } from "@/lib/queries/credits";

export const metadata: Metadata = { title: "Créditos" };

/**
 * Dados: getCreditSummary (lib/queries/credits.ts) — MESMA FORMA do contrato
 * GET /api/credits (app/api/credits/route.ts). `kind`:
 * purchase | bonus | reservation | settlement | refund | adjustment.
 */

export default async function CreditosPage({
  searchParams,
}: {
  searchParams: Promise<{ pacote?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const initialPackageCode =
    typeof params.pacote === "string" && params.pacote.trim().length > 0
      ? params.pacote.trim()
      : undefined;

  const data = await getCreditSummary(session.orgId);
  // Sem plano na carteira: referência = última compra (extrato, mais recente primeiro) ou 100.
  const lastTopUp = data.transactions.find(
    (tx) => tx.kind === "purchase" && tx.delta > 0,
  );
  const gaugeMax = Math.max(data.balance, lastTopUp?.delta ?? 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Créditos"
        description="Carteira da organização: saldo e extrato."
      />

      <section
        aria-label="Saldo da carteira"
        className="bg-void-900 border border-void-700 p-6"
      >
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
          {data.balance > 0 ? (
            <AnimatedCircularProgressBar
              value={data.balance}
              max={gaugeMax}
              unit="créditos"
              ariaLabel={`Saldo: ${data.balance.toLocaleString("pt-BR")} de ${gaugeMax.toLocaleString("pt-BR")} créditos`}
            />
          ) : (
            <p className="font-display text-h2 tabular-nums text-alabaster-100">
              {data.balance.toLocaleString("pt-BR")} créditos
            </p>
          )}
          <p className="max-w-prose text-body leading-relaxed text-alabaster-300">
            O saldo e o extrato da organização mostram os créditos disponíveis e
            cada movimentação registrada.
          </p>
        </div>
      </section>

      <section
        aria-labelledby="como-title"
        className="bg-void-900 border border-void-700 p-6"
      >
        <h2
          id="como-title"
          className="font-mono text-micro uppercase text-alabaster-400"
        >
          Comprar créditos via Pix
        </h2>
        <p className="mt-2 max-w-prose text-body leading-relaxed text-alabaster-300">
          Escolha o pacote e gere o QR Code Pix na hora. Os créditos entram na
          carteira assim que o pagamento é confirmado.
        </p>
        <PixCheckout
          packages={data.packages}
          gatewayEnabled={isAbacatePayConfigured()}
          initialPackageCode={initialPackageCode}
        />
      </section>

      <section aria-labelledby="extrato-title">
        <h2
          id="extrato-title"
          className="font-mono text-micro uppercase text-alabaster-400"
        >
          Extrato
        </h2>
        <div className="mt-3">
          {data.transactions.length === 0 ? (
            <EmptyState
              title="Sem transações"
              description="A carteira registra compras, bônus, reservas e liquidações de varreduras — o extrato aparece aqui."
              prompt="aguardando primeira transação"
            />
          ) : (
            <CreditTransactionsTable
              transactions={data.transactions}
              ariaLabel="Extrato de créditos"
            />
          )}
        </div>
      </section>
    </div>
  );
}
