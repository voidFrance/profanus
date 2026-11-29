import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { ArrowLink, PrimaryLink } from "@/app/(app)/_components/actions";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { SeverityBadge } from "@/app/(app)/_components/status";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { getSession } from "@/lib/auth";
import { getFindingSeverityCounts, listFindings } from "@/lib/queries/findings";
import { SEVERITY_ORDER, type FindingSeverity } from "@/lib/queries/shared";

export const metadata: Metadata = { title: "Achados" };

const SEVERITY_ALIASES: Record<string, FindingSeverity> = {
  crit: "crit",
  critical: "crit",
  high: "high",
  med: "med",
  medium: "med",
  low: "low",
  info: "low",
};

const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  crit: "Crítica",
  high: "Alta",
  med: "Média",
  low: "Baixa",
};

function parseSeverity(raw: string | string[] | undefined): FindingSeverity | undefined {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toLowerCase();
  return value ? SEVERITY_ALIASES[value] : undefined;
}

function filterHref(severity?: FindingSeverity): Route {
  return (severity ? `/findings?severidade=${severity}` : "/findings") as Route;
}

export default async function FindingsPage({
  searchParams,
}: {
  searchParams: Promise<{ severidade?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const severityFilter = parseSeverity(params.severidade);
  const [page, counts] = await Promise.all([
    listFindings(session.orgId, { severity: severityFilter, limit: 100 }),
    getFindingSeverityCounts(session.orgId),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Achados"
        description="Confirmados com prova. A severidade define a ordem de correção."
        action={<RefreshButton label="Atualizar lista de achados" />}
      />

      <nav
        aria-label="Filtrar achados por severidade"
        className="flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-void-700 bg-void-850 p-1"
      >
        <Link
          href={filterHref()}
          aria-current={!severityFilter ? "page" : undefined}
          className={[
            "min-h-8 shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium",
            "transition-[color,background-color] duration-(--motion-dur-2) ease-out",
            !severityFilter
              ? "bg-void-700 text-alabaster-100"
              : "text-alabaster-300 hover-fine:bg-void-800/60 hover-fine:text-alabaster-100",
          ].join(" ")}
        >
          Todas
          <span className="ml-1.5 font-mono text-[11px] text-alabaster-400 tabular-nums">{counts.total}</span>
        </Link>
        {SEVERITY_ORDER.map((severity) => {
          const active = severityFilter === severity;
          return (
            <Link
              key={severity}
              href={filterHref(severity)}
              aria-current={active ? "page" : undefined}
              className={[
                "min-h-8 shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium",
                "transition-[color,background-color] duration-(--motion-dur-2) ease-out",
                active
                  ? "bg-void-700 text-alabaster-100"
                  : "text-alabaster-300 hover-fine:bg-void-800/60 hover-fine:text-alabaster-100",
              ].join(" ")}
            >
              {SEVERITY_LABEL[severity]}
              <span className="ml-1.5 font-mono text-[11px] text-alabaster-400 tabular-nums">{counts[severity]}</span>
            </Link>
          );
        })}
      </nav>

      {page.findings.length === 0 ? (
        <EmptyState
          title={severityFilter ? "Nenhum achado nesta severidade" : "Sem achados registados"}
          description={
            severityFilter
              ? "O filtro atual não devolve achados. Volte a todas as severidades para ver a lista completa."
              : "Uma varredura concluída sem diferenças entre o comportamento observado e o esperado não produz achados."
          }
          action={
            severityFilter ? (
              <PrimaryLink href="/findings">Ver todos os achados</PrimaryLink>
            ) : (
              <PrimaryLink href="/runs">Ver runs</PrimaryLink>
            )
          }
        />
      ) : (
        <DataTable aria-label="Lista de achados" minWidth={940}>
          <DataThead>
            <DataTr>
              <DataTh>Severidade</DataTh>
              <DataTh>Título</DataTh>
              <DataTh>Alvo</DataTh>
              <DataTh>Endpoint</DataTh>
              <DataTh>
                <span className="sr-only">Ação</span>
              </DataTh>
            </DataTr>
          </DataThead>
          <DataTbody>
            {page.findings.map((finding) => (
              <DataTr key={finding.id}>
                <DataTd>
                  <SeverityBadge severity={finding.severity} />
                </DataTd>
                <DataTd className="max-w-[420px]">
                  <span className="line-clamp-2 text-[13.5px] font-medium text-alabaster-100">
                    {finding.title}
                  </span>
                </DataTd>
                <DataTd className="max-w-44">
                  <span
                    className="block truncate text-xs text-alabaster-300"
                    title={finding.assetValue}
                  >
                    {finding.assetValue}
                  </span>
                </DataTd>
                <DataTd className="max-w-[260px]">
                  <span
                    className="block truncate font-mono text-[11px] text-alabaster-400"
                    title={finding.endpoint}
                  >
                    {finding.endpoint}
                  </span>
                </DataTd>
                <DataTd className="text-right">
                  <ArrowLink href={`/findings/${finding.id}` as Route}>Abrir</ArrowLink>
                </DataTd>
              </DataTr>
            ))}
          </DataTbody>
        </DataTable>
      )}
    </div>
  );
}
