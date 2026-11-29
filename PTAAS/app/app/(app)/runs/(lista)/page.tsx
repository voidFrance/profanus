import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { ArrowLink, PrimaryLink } from "@/app/(app)/_components/actions";
import { RunStatus } from "@/app/(app)/_components/status";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { getRunStateCounts, listRuns } from "@/lib/queries/runs";
import { RUN_STATES, type RunState } from "@/lib/queries/shared";

export const metadata: Metadata = { title: "Runs" };

const FILTERS: ReadonlyArray<{ state?: RunState; label: string }> = [
  { label: "Todos" },
  { state: "running", label: "Em curso" },
  { state: "pending", label: "Na fila" },
  { state: "done", label: "Concluídos" },
  { state: "error", label: "Erros" },
];

function parseState(raw: string | string[] | undefined): RunState | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return RUN_STATES.find((state) => state === value);
}

function filterHref(state?: RunState): Route {
  return (state ? `/runs?estado=${state}` : "/runs") as Route;
}

export default async function RunsPage({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const params = await searchParams;
  const stateFilter = parseState(params.estado);
  const [runs, counts] = await Promise.all([
    listRuns(session.orgId, { state: stateFilter, limit: 100 }),
    getRunStateCounts(session.orgId),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Runs"
        description="Execuções por alvo, com estado, duração e achados confirmados."
        action={<RefreshButton label="Atualizar lista de runs" />}
      />

      <nav
        aria-label="Filtrar runs por estado"
        className="flex max-w-full flex-wrap items-center gap-1 rounded-lg border border-void-700 bg-void-850 p-1"
      >
        {FILTERS.map((filter) => {
          const active = filter.state === stateFilter;
          return (
            <Link
              key={filter.state ?? "all"}
              href={filterHref(filter.state)}
              aria-current={active ? "page" : undefined}
              className={[
                "min-h-8 shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-[13px] font-medium",
                "transition-[color,background-color] duration-(--motion-dur-2) ease-out",
                active
                  ? "bg-void-700 text-alabaster-100"
                  : "text-alabaster-300 hover-fine:bg-void-800/60 hover-fine:text-alabaster-100",
              ].join(" ")}
            >
              {filter.label}
              <span className="ml-1.5 font-mono text-[11px] text-alabaster-400 tabular-nums">{filter.state ? counts[filter.state] : counts.total}</span>
            </Link>
          );
        })}
      </nav>

      {runs.length === 0 ? (
        <EmptyState
          title={stateFilter ? "Nenhum run neste estado" : "Sem varreduras registadas"}
          description={
            stateFilter
              ? "O filtro atual não devolve execuções. Volte a todos os runs para ver o histórico completo."
              : "Um run arranca depois de a posse do alvo estar confirmada por registo TXT."
          }
          action={
            stateFilter ? (
              <PrimaryLink href="/runs">Ver todos os runs</PrimaryLink>
            ) : (
              <PrimaryLink href="/assets">Ver alvos</PrimaryLink>
            )
          }
        />
      ) : (
        <DataTable aria-label="Lista de runs" minWidth={760}>
          <DataThead>
            <DataTr>
              <DataTh>Estado</DataTh>
              <DataTh>Alvo</DataTh>
              <DataTh>Início</DataTh>
              <DataTh>Duração</DataTh>
              <DataTh>Achados</DataTh>
              <DataTh>
                <span className="sr-only">Ação</span>
              </DataTh>
            </DataTr>
          </DataThead>
          <DataTbody>
            {runs.map((run) => (
              <DataTr key={run.id}>
                <DataTd>
                  <RunStatus state={run.state} />
                </DataTd>
                <DataTd className="max-w-64">
                  <span
                    className="block truncate text-[13.5px] font-medium text-alabaster-100"
                    title={run.assetValue}
                  >
                    {run.assetValue}
                  </span>
                </DataTd>
                <DataTd className="whitespace-nowrap text-xs text-alabaster-300 tabular-nums">
                  {formatDetected(run.startedAt)}
                </DataTd>
                <DataTd className="whitespace-nowrap text-xs text-alabaster-300 tabular-nums">
                  {formatDuration(run.startedAt, run.finishedAt)}
                </DataTd>
                <DataTd
                  className="text-xs text-alabaster-100 tabular-nums"
                  title={
                    run.critCount > 0
                      ? `${run.critCount} ${run.critCount === 1 ? "crítico" : "críticos"}`
                      : undefined
                  }
                >
                  {run.findingsCount}
                </DataTd>
                <DataTd className="text-right">
                  <ArrowLink href={`/runs/${run.id}` as Route}>Abrir</ArrowLink>
                </DataTd>
              </DataTr>
            ))}
          </DataTbody>
        </DataTable>
      )}
    </div>
  );
}
