import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { DataTable, DataTbody, DataTd, DataTh, DataThead, DataTr } from "@/app/(app)/_components/table";
import { getSession } from "@/lib/auth";
import { formatDetected } from "@/lib/queries/format";

export const metadata: Metadata = { title: "Créditos" };

/**
 * Contrato de GET /api/credits (fonte desta página).
 * `kind`: purchase | bonus | reservation | settlement | refund | adjustment.
 */
interface CreditTransaction {
  id: string;
  kind: string;
  delta: number;
  balanceAfter: number;
  reference: string | null;
  createdAt: string;
}

interface CreditPackage {
  code: string;
  name: string;
  priceCents: number;
  credits: number;
  bonusCredits: number;
}

interface CreditSummary {
  balance: number;
  transactions: CreditTransaction[];
  packages: CreditPackage[];
}

/**
 * MOCK (F2-UI, ordem do dono via CHEFAO): a forma é EXATAMENTE a do contrato
 * GET /api/credits; os valores aterram até a BD subir. Trocar por leitura real
 * (withTenant, mesma forma) — nada aqui muda de estrutura na troca.
 */
const MOCK: CreditSummary = {
  balance: 1240,
  transactions: [
    {
      id: "a1f3c2d4-0000-4000-8000-000000000001",
      kind: "settlement",
      delta: 140,
      balanceAfter: 1240,
      reference: "run-9f3a21c4 (sobra de liquidação)",
      createdAt: "2026-11-29T18:42:11Z",
    },
    {
      id: "a1f3c2d4-0000-4000-8000-000000000002",
      kind: "reservation",
      delta: -360,
      balanceAfter: 1100,
      reference: "run-9f3a21c4 (run.standard)",
      createdAt: "2026-11-29T18:39:02Z",
    },
    {
      id: "a1f3c2d4-0000-4000-8000-000000000003",
      kind: "bonus",
      delta: 200,
      balanceAfter: 1460,
      reference: "bônus de lançamento",
      createdAt: "2026-11-28T11:05:47Z",
    },
    {
      id: "a1f3c2d4-0000-4000-8000-000000000004",
      kind: "purchase",
      delta: 1000,
      balanceAfter: 1260,
      reference: "pacote volume",
      createdAt: "2026-11-27T09:14:30Z",
    },
  ],
  packages: [
    { code: "partida", name: "Partida", priceCents: 9900, credits: 500, bonusCredits: 0 },
    { code: "reserva", name: "Reserva", priceCents: 39900, credits: 2000, bonusCredits: 200 },
    { code: "volume", name: "Volume", priceCents: 149000, credits: 10000, bonusCredits: 1500 },
  ],
};

const KIND_LABEL: Record<string, string> = {
  purchase: "Compra",
  bonus: "Bônus",
  reservation: "Reserva",
  settlement: "Liquidação",
  refund: "Reembolso",
  adjustment: "Ajuste",
};

function brl(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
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

  const data = MOCK; // MOCK (ver nota acima) — trocar pela leitura real da carteira.

  return (
    <div className="space-y-6">
      <PageHeader
        title="Créditos"
        description="Carteira da organização: saldo, extrato e pacotes."
      />

      <section
        aria-label="Saldo da carteira"
        className="surface-forged rounded-lg border border-border-hairline p-6"
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-alabaster-400">
          <span aria-hidden="true" className="mr-1.5 text-ember">
            $
          </span>
          cat carteira
        </p>
        <p className="mt-2 font-mono text-4xl font-medium leading-none tabular-nums text-alabaster-100">
          {data.balance}
          <span className="ml-2 text-base font-normal text-alabaster-400">créditos</span>
        </p>
        <p className="mt-3 max-w-prose text-[13px] leading-relaxed text-alabaster-300">
          Cada varredura reserva créditos pelo perfil escolhido; a sobra volta na
          liquidação. O extrato abaixo registra cada movimento.
        </p>
      </section>

      <section aria-labelledby="pacotes-title">
        <h2
          id="pacotes-title"
          className="font-mono text-[11px] uppercase tracking-[0.16em] text-alabaster-400"
        >
          Pacotes
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {data.packages.map((pkg) => (
            <article
              key={pkg.code}
              className="flex flex-col rounded-lg border border-border-hairline bg-surface-elevated p-4"
            >
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-alabaster-400">
                {pkg.name}
              </p>
              <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-alabaster-100">
                {brl(pkg.priceCents)}
              </p>
              <p className="mt-1.5 text-[13px] tabular-nums text-alabaster-300">
                {pkg.credits} créditos
                {pkg.bonusCredits > 0 ? (
                  <span className="ml-1.5 text-ember-hot">+{pkg.bonusCredits} bônus</span>
                ) : null}
              </p>
              <button
                type="button"
                disabled
                title="Compra pelo gateway chega na próxima fase"
                className="mt-4 inline-flex h-9 cursor-not-allowed items-center justify-center rounded-md border border-border-hairline bg-surface-interactive font-mono text-[13px] text-alabaster-100 opacity-50"
              >
                Comprar
              </button>
              <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
                gateway em breve
              </p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="extrato-title">
        <h2
          id="extrato-title"
          className="font-mono text-[11px] uppercase tracking-[0.16em] text-alabaster-400"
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
                    <DataTd className="whitespace-nowrap py-2.5 text-xs text-alabaster-300 tabular-nums">
                      {formatDetected(tx.createdAt)}
                    </DataTd>
                    <DataTd className="py-2.5 text-[13px] text-alabaster-100">
                      {KIND_LABEL[tx.kind] ?? tx.kind}
                    </DataTd>
                    <DataTd className="py-2.5 font-mono text-[13px] tabular-nums">
                      <Delta value={tx.delta} />
                    </DataTd>
                    <DataTd className="py-2.5 font-mono text-[13px] tabular-nums text-alabaster-300">
                      {tx.balanceAfter}
                    </DataTd>
                    <DataTd className="max-w-56 py-2.5">
                      {tx.reference ? (
                        <span className="block truncate font-mono text-xs text-alabaster-400" title={tx.reference}>
                          {tx.reference}
                        </span>
                      ) : (
                        <span className="text-xs text-alabaster-400">—</span>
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
