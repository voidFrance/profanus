import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { AnimatedCircularProgressBar } from "@/components/vendor/animated-circular-progress-bar";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { getSession } from "@/lib/auth";
import { getCreditSummary } from "@/lib/queries/credits";
import { formatDetected } from "@/lib/queries/format";

export const metadata: Metadata = { title: "Créditos" };

/**
 * Dados: getCreditSummary (lib/queries/credits.ts) — MESMA FORMA do contrato
 * GET /api/credits (app/api/credits/route.ts). `kind`:
 * purchase | bonus | reservation | settlement | refund | adjustment.
 */

const KIND_LABEL: Record<string, string> = {
  purchase: "Compra",
  bonus: "Bônus",
  reservation: "Reserva",
  settlement: "Liquidação",
  refund: "Reembolso",
  adjustment: "Ajuste",
};

/** Crédito entra em verde (output semântico); consumo fica neutro — não é erro. */
function Delta({ value }: { value: number }) {
  if (value > 0) return <span className="text-state-verified">+{value}</span>;
  if (value < 0) return <span>-{Math.abs(value)}</span>;
  return <span className="text-alabaster-400">0</span>;
}

export default async function CreditosPage() {
  const session = await getSession();
  if (!session) redirect("/login");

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
          Como adicionar créditos
        </h2>
        <p className="mt-3 max-w-prose text-body leading-relaxed text-alabaster-300">
          Créditos são adicionados pela equipe Profanus.
        </p>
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
            <DataTable aria-label="Extrato de créditos" minWidth={640}>
              <DataThead>
                <DataTr>
                  <DataTh>Quando</DataTh>
                  <DataTh>Tipo</DataTh>
                  <DataTh>Movimento</DataTh>
                  <DataTh>Saldo após</DataTh>
                  <DataTh>Referência</DataTh>
                </DataTr>
              </DataThead>
              <DataTbody>
                {data.transactions.map((tx) => (
                  <DataTr key={tx.id}>
                    <DataTd className="whitespace-nowrap py-2.5 text-micro text-alabaster-300 tabular-nums">
                      {formatDetected(tx.createdAt)}
                    </DataTd>
                    <DataTd className="py-2.5 text-body text-alabaster-100">
                      {KIND_LABEL[tx.kind] ?? tx.kind}
                    </DataTd>
                    <DataTd className="py-2.5 font-mono text-body tabular-nums">
                      <Delta value={tx.delta} />
                    </DataTd>
                    <DataTd className="py-2.5 font-mono text-body tabular-nums text-alabaster-300">
                      {tx.balanceAfter}
                    </DataTd>
                    <DataTd className="max-w-56 py-2.5">
                      {tx.reference ? (
                        <span
                          className="block truncate font-mono text-micro text-alabaster-400"
                          title={tx.reference}
                        >
                          {tx.reference}
                        </span>
                      ) : (
                        <span className="text-micro text-alabaster-400">—</span>
                      )}
                    </DataTd>
                  </DataTr>
                ))}
              </DataTbody>
            </DataTable>
          )}
        </div>
      </section>
    </div>
  );
}
