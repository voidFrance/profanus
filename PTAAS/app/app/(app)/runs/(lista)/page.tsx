import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { PrimaryLink } from "@/app/(app)/_components/actions";
import { RunStatus } from "@/app/(app)/_components/status";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import { ExitChip, runExitCode } from "@/components/fx/exit-chip";
import { CallChip } from "@/components/ui/call-chip";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { listRuns } from "@/lib/queries/runs";
import { RUN_STATES, type RunState } from "@/lib/queries/shared";

export const metadata: Metadata = { title: "Varreduras" };

const FILTERS: ReadonlyArray<{ state?: RunState; label: string }> = [
  { label: "Todos" },
  { state: "running", label: "Em curso" },
  { state: "pending", label: "Agendada" },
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
  const runs = await listRuns(session.orgId, {
    state: stateFilter,
    limit: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Varreduras"
        description="Execuções por alvo, com estado, duração e achados confirmados."
        action={<RefreshButton label="Atualizar lista de varreduras" />}
      />

      <nav
        aria-label="Filtrar varreduras por estado"
        className="flex max-w-full flex-wrap items-center gap-1 border border-void-700 bg-void-900 p-1"
      >
        {FILTERS.map((filter) => {
          const active = filter.state === stateFilter;
          return (
            <Link
              key={filter.state ?? "all"}
              href={filterHref(filter.state)}
              aria-current={active ? "page" : undefined}
              className={[
                "min-h-8 shrink-0 whitespace-nowrap px-3 py-1.5 text-body font-medium",
                "transition-[color,background-color] duration-(--motion-dur-2) ease-smooth",
                active
                  ? "bg-void-800 text-alabaster-100"
                  : "text-alabaster-300 hover-fine:bg-void-850 hover-fine:text-alabaster-100",
              ].join(" ")}
            >
              {filter.label}
            </Link>
          );
        })}
      </nav>

      {runs.length === 0 ? (
        <EmptyState
          title={
            stateFilter
              ? "Nenhuma varredura neste estado"
              : "Sem varreduras registradas"
          }
          description={
            stateFilter
              ? "O filtro atual não devolve execuções. Volte a todas as varreduras para ver o histórico completo."
              : "Uma varredura é agendada depois que a posse do alvo é confirmada por registro TXT."
          }
          prompt={stateFilter ? undefined : "aguardando posse do alvo"}
          action={
            stateFilter ? (
              <PrimaryLink href="/runs">Ver todas as varreduras</PrimaryLink>
            ) : (
              <PrimaryLink href="/assets">Ver alvos</PrimaryLink>
            )
          }
        />
      ) : (
        <DataTable aria-label="Lista de varreduras" minWidth={760}>
          <DataThead>
            <DataTr>
              <DataTh>Estado</DataTh>
              <DataTh>Alvo</DataTh>
              <DataTh>Início</DataTh>
              <DataTh>Duração</DataTh>
              <DataTh>Achados</DataTh>
            </DataTr>
          </DataThead>
          <DataTbody>
            {runs.map((run) => {
              const exitCode = runExitCode(run.state);
              return (
                <DataTr
                  key={run.id}
                  className="group relative hover-fine:bg-void-850/60 active:bg-void-800 has-[:focus-visible]:bg-void-850/60"
                >
                  <DataTd className="py-2.5">
                    <span
                      aria-hidden="true"
                      className="mr-1.5 inline-block font-mono text-ember opacity-0 transition-opacity duration-(--motion-dur-1) ease-smooth group-hover:opacity-100 group-focus-within:opacity-100"
                    >
                      $
                    </span>
                    {run.state === "running" ? (
                      <CallChip
                        status="running"
                        name="varredura"
                        startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
                      />
                    ) : (
                      <RunStatus state={run.state} />
                    )}
                    {exitCode === null ? null : (
                      <span className="ml-2.5">
                        <ExitChip code={exitCode} ok={run.state === "done"} />
                      </span>
                    )}
                  </DataTd>
                  <DataTd className="max-w-64 py-2.5">
                    <Link
                      href={`/runs/${run.id}` as Route}
                      title={run.assetValue}
                      className="block truncate text-body font-medium text-alabaster-100 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ember"
                    >
                      {run.assetValue}
                    </Link>
                  </DataTd>
                  <DataTd className="whitespace-nowrap py-2.5 text-micro text-alabaster-300 tabular-nums">
                    {formatDetected(run.startedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap py-2.5 font-mono text-micro text-alabaster-300 tabular-nums">
                    {formatDuration(run.startedAt, run.finishedAt)}
                  </DataTd>
                  <DataTd className="whitespace-nowrap py-2.5 text-micro tabular-nums">
                    <span className="text-alabaster-100">
                      {run.findingsCount}
                    </span>
                    {run.critCount > 0 ? (
                      <span className="ml-2 text-sev-critical">
                        {run.critCount}{" "}
                        {run.critCount === 1 ? "crítico" : "críticos"}
                      </span>
                    ) : null}
                  </DataTd>
                </DataTr>
              );
            })}
          </DataTbody>
        </DataTable>
      )}
    </div>
  );
}
