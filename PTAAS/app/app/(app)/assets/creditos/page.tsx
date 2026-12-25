import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { EmptyState } from "@/app/(app)/_components/console-states";
import {
  CreditTransactionsTable,
  formatBrl,
} from "@/app/(app)/_components/credit-ui";
import { PageHeader } from "@/app/(app)/_components/page-header";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { Frame } from "@/components/hud/frame";
import { SectionLabel } from "@/components/hud/section-label";
import { buttonClasses } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { getCreditSummary } from "@/lib/queries/credits";

export const metadata: Metadata = { title: "Créditos · Alvos" };

const PROFILES = [
  { key: "run.avulso", label: "Avulso" },
  { key: "run.quick", label: "Rápida" },
  { key: "run.standard", label: "Padrão" },
  { key: "run.deep", label: "Profunda" },
] as const;

export default async function AssetsCreditosPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const data = await getCreditSummary(session.orgId);
  const costs = new Map(data.costs.map((cost) => [cost.key, cost.credits]));

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/assets", label: "Alvos" }}
        title="Créditos"
        description="Saldo da organização para varreduras."
        action={
          <Link
            href={"/creditos" as Route}
            className={buttonClasses({ variant: "outline", size: "md" })}
          >
            Extrato completo
          </Link>
        }
      />

      <Frame header="SALDO DISPONÍVEL" meta="ORGANIZAÇÃO">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p className="font-display text-h2 font-bold uppercase tabular-nums text-alabaster-100">
              {data.balance.toLocaleString("pt-BR")}{" "}
              <span className="font-mono text-body font-medium uppercase text-alabaster-300">
                créditos
              </span>
            </p>
            <p className="mt-2 max-w-prose text-body text-alabaster-300">
              A varredura reserva créditos ao começar. O extrato registra a
              liquidação e o reembolso.
            </p>
          </div>
          <Link
            href={"/creditos" as Route}
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            Adicionar créditos
          </Link>
        </div>
      </Frame>

      <section aria-labelledby="custos-title" className="space-y-3">
        <SectionLabel index="01">
          <span id="custos-title">Custo por varredura</span>
        </SectionLabel>
        <Frame header="PERFIL" meta="CRÉDITOS">
          <dl className="grid grid-cols-1 gap-px bg-void-700 sm:grid-cols-2 lg:grid-cols-4">
            {PROFILES.map((profile) => {
              const cost = costs.get(profile.key);
              const runs =
                cost !== undefined && cost > 0
                  ? Math.floor(data.balance / cost)
                  : null;
              return (
                <div key={profile.key} className="bg-void-900 px-4 py-4">
                  <dt className="font-mono text-micro uppercase text-alabaster-400">
                    {profile.label}
                  </dt>
                  <dd className="mt-2 font-mono text-h3 font-semibold tabular-nums text-alabaster-100">
                    {cost ?? "—"}
                  </dd>
                  <dd className="mt-1 text-micro text-alabaster-400">
                    {runs === null
                      ? "custo indisponível"
                      : `${runs.toLocaleString("pt-BR")} ${
                          runs === 1 ? "varredura" : "varreduras"
                        } com o saldo`}
                  </dd>
                </div>
              );
            })}
          </dl>
        </Frame>
      </section>

      <section aria-labelledby="pacotes-title" className="space-y-3">
        <SectionLabel index="02">
          <span id="pacotes-title">Pacotes</span>
        </SectionLabel>
        {data.packages.length === 0 ? (
          <EmptyState
            title="Nenhum pacote disponível"
            description="A equipe Profanus adiciona os créditos. Fale com o responsável pela sua organização."
          />
        ) : (
          <DataTable aria-label="Pacotes de créditos" minWidth={640}>
            <DataThead>
              <DataTr>
                <DataTh>Pacote</DataTh>
                <DataTh>Créditos</DataTh>
                <DataTh>Bônus</DataTh>
                <DataTh>Preço</DataTh>
                <DataTh>
                  <span className="sr-only">Ação</span>
                </DataTh>
              </DataTr>
            </DataThead>
            <DataTbody>
              {data.packages.map((pack) => (
                <DataTr key={pack.code}>
                  <DataTd className="py-2.5 text-body text-alabaster-100">
                    {pack.name}
                  </DataTd>
                  <DataTd className="py-2.5 font-mono text-body tabular-nums text-alabaster-100">
                    {pack.credits.toLocaleString("pt-BR")}
                  </DataTd>
                  <DataTd className="py-2.5 font-mono text-body tabular-nums text-alabaster-300">
                    {pack.bonusCredits > 0
                      ? `+${pack.bonusCredits.toLocaleString("pt-BR")}`
                      : "—"}
                  </DataTd>
                  <DataTd className="py-2.5 font-mono text-body tabular-nums text-alabaster-100">
                    {formatBrl(pack.priceCents)}
                  </DataTd>
                  <DataTd className="py-2.5 text-right">
                    <Link
                      href={`/creditos?pacote=${encodeURIComponent(pack.code)}` as Route}
                      className={buttonClasses({ variant: "outline", size: "sm" })}
                    >
                      Solicitar
                    </Link>
                  </DataTd>
                </DataTr>
              ))}
            </DataTbody>
          </DataTable>
        )}
      </section>

      <section aria-labelledby="movimentacoes-title" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <SectionLabel index="03" className="min-w-0 flex-1">
            <span id="movimentacoes-title">Últimas movimentações</span>
          </SectionLabel>
          <ArrowLink href={"/creditos" as Route}>Extrato completo</ArrowLink>
        </div>
        {data.transactions.length === 0 ? (
          <EmptyState
            title="Nenhum movimento de créditos ainda."
            description="Compras, bônus, reservas e liquidações aparecem aqui."
          />
        ) : (
          <CreditTransactionsTable
            transactions={data.transactions}
            ariaLabel="Últimas movimentações de créditos"
            limit={5}
          />
        )}
      </section>
    </div>
  );
}