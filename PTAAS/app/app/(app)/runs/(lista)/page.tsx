import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { PrimaryLink } from "@/app/(app)/_components/actions";
import { RunsTable } from "@/app/(app)/runs/_components/runs-table";
import { getSession } from "@/lib/auth";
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
  const now = Date.now();
  const runs = await listRuns(session.orgId, {
    state: stateFilter,
    limit: 100,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Varreduras"
        description="Execuções por alvo, com estado, duração e achados confirmados."
        action={
          <span className="flex items-center gap-2">
            <PrimaryLink href="/assets">Nova varredura</PrimaryLink>
            <RefreshButton label="Atualizar lista de varreduras" />
          </span>
        }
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
            stateFilter ? "Nenhuma varredura neste estado" : "Sem varreduras registradas"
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
        <RunsTable runs={runs} now={now} />
      )}
    </div>
  );
}
