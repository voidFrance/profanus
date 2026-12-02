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
import { PixelCard } from "@/components/fx/pixel-card";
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

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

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
  const salesNumber = process.env.NEXT_PUBLIC_SALES_WHATSAPP;
  const salesHref = salesNumber
    ? `https://wa.me/${salesNumber}?text=${encodeURIComponent("Olá, gostaria de contratar créditos para a minha organização.")}`
    : null;
  // Sem plano na carteira: referência = última compra (extrato, mais recente primeiro) ou 100.
  const lastTopUp = data.transactions.find(
    (tx) => tx.kind === "purchase" && tx.delta > 0,
  );
  const gaugeMax = Math.max(data.balance, lastTopUp?.delta ?? 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Créditos"
        description="Carteira da organização: saldo, extrato e pacotes."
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

      <section aria-labelledby="pacotes-title">
        <h2
          id="pacotes-title"
          className="font-mono text-micro uppercase text-alabaster-400"
        >
          Pacotes
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {data.packages.map((pkg, i) => (
            <PixelCard key={pkg.code} className="frame" introDelay={i * 90}>
              <article className="flex h-full flex-col p-4">
                <p className="font-mono text-micro uppercase text-alabaster-400">
                  {pkg.name}
                </p>
                <p className="mt-2 font-display text-h2 tabular-nums text-alabaster-100">
                  {brl(pkg.priceCents)}
                </p>
                <p className="mt-1.5 text-body tabular-nums text-alabaster-300">
                  {pkg.credits} créditos
                  {pkg.bonusCredits > 0 ? (
                    <span className="ml-1.5 text-ember-hot">
                      +{pkg.bonusCredits} bônus
                    </span>
                  ) : null}
                </p>
                {salesHref ? (
                  <a
                    href={salesHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-4 inline-flex h-9 items-center justify-center border border-ember bg-ember px-3 font-mono text-body text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:bg-blood focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                  >
                    Falar com vendas
                  </a>
                ) : (
                  <p className="mt-4 text-micro leading-relaxed text-alabaster-400">
                    A contratação de créditos é feita diretamente com a equipe comercial.
                  </p>
                )}
              </article>
            </PixelCard>
          ))}
        </div>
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
