import type { Metadata, Route } from "next";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { PhaseStatus, RunStatus, SeverityBadge } from "@/app/(app)/_components/status";
import { DetailFx } from "@/components/fx/detail-fx";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration, shortId } from "@/lib/queries/format";
import { getRunDetail, type RunPhaseItem } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Run" };

const PHASE_LABEL: Record<string, string> = {
  e0: "Coleta",
  e1: "Superfície",
  e2: "Dependências",
  e3: "Classes",
  e4: "Confirmação",
  e5: "Relatório",
};

function readablePhase(name: string, ordinal: number | null): { label: string; code: string | null } {
  const match = /^e([0-5])$/i.exec(name.trim());
  const key = match
    ? `e${match[1]}`
    : ordinal !== null && ordinal >= 0 && ordinal <= 5
      ? `e${ordinal}`
      : null;

  if (!key) return { label: name, code: null };
  return {
    label: PHASE_LABEL[key] ?? name,
    code: key.toUpperCase(),
  };
}

function counter(phase: RunPhaseItem, key: string): number | undefined {
  const value = phase.counters[`${phase.name.toLowerCase()}.${key}`];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function phaseDuration(phase: RunPhaseItem): string {
  if (phase.startedAt && phase.finishedAt) {
    return formatDuration(phase.startedAt, phase.finishedAt);
  }
  const seconds = counter(phase, "seconds");
  if (seconds === undefined) return "—";
  return `${seconds.toFixed(2).replace(".", ",")}s`;
}

function Dot({ state }: { state: RunPhaseItem["state"] }) {
  return (
    <span
      aria-hidden="true"
      className={[
        "size-2.5 rounded-full",
        state === "done"
          ? "bg-ok"
          : state === "running"
            ? "bg-warn ring-4 ring-warn/15"
            : state === "error"
              ? "bg-crit"
              : "border border-void-600 bg-void-900",
      ].join(" ")}
    />
  );
}

export default async function RunDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");

  const { id } = await params;
  const detail = await getRunDetail(session.orgId, id);
  if (!detail) notFound();

  const { run, asset, phases, coverage, findings, findingsCount, critCount } = detail;
  const donePhases = phases.filter((phase) => phase.state === "done").length;

  return (
    <div className="fx-stagger space-y-6">
      <PageHeader
        back={{ href: "/runs", label: "Runs" }}
        title={asset.value}
        description={`Início ${formatDetected(run.startedAt)} · ${formatDuration(run.startedAt, run.finishedAt)} · ${findingsCount} ${findingsCount === 1 ? "achado" : "achados"}`}
        meta={`run ${shortId(run.id)}`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <RunStatus state={run.state} />
            <RefreshButton label="Atualizar detalhe do run" />
          </div>
        }
      />

      <section
        aria-labelledby="phases-title"
        className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-5 py-3.5">
          <h2 id="phases-title" className="text-sm font-medium text-alabaster-100">
            Fases
          </h2>
          <span className="font-mono text-[10.5px] text-alabaster-400 tabular-nums">
            {donePhases}/{phases.length}
          </span>
        </header>

        {phases.length === 0 ? (
          <p className="px-5 py-8 text-sm text-alabaster-400">
            O motor ainda não reportou fases para esta varredura.
          </p>
        ) : (
          <ol className="fx-stagger relative px-2 py-2 before:absolute before:bottom-5 before:left-[18px] before:top-5 before:w-px before:bg-void-700">
            {phases.map((phase) => {
              const meta = readablePhase(phase.name, phase.ordinal);
              const observations = counter(phase, "observations");
              const covered = counter(phase, "coverage");
              const errors = counter(phase, "errors");
              const running = phase.state === "running";

              return (
                <li
                  key={phase.id}
                  className={[
                    "relative grid grid-cols-[20px_minmax(0,1fr)] items-start gap-3 rounded-lg px-2 py-3",
                    running ? "bg-void-850/70" : "",
                  ].join(" ")}
                >
                  <span className="relative z-10 mt-1 grid size-5 place-items-center">
                    <Dot state={phase.state} />
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <span className="text-sm font-medium text-alabaster-100">
                        {meta.label}
                      </span>
                      {meta.code ? (
                        <span className="font-mono text-[10px] tracking-[0.08em] text-alabaster-400">
                          {meta.code}
                        </span>
                      ) : null}
                      <span className="ml-auto">
                        <PhaseStatus state={phase.state} />
                      </span>
                    </div>

                    {phase.state !== "pending" ? (
                      <p className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-alabaster-400 tabular-nums">
                        <span>{phaseDuration(phase)}</span>
                        {observations !== undefined ? (
                          <span>{observations} observações</span>
                        ) : null}
                        {covered !== undefined ? <span>{covered} cobertos</span> : null}
                        {errors !== undefined && errors > 0 ? (
                          <span className="text-crit">
                            {errors} {errors === 1 ? "erro" : "erros"}
                          </span>
                        ) : null}
                      </p>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section
        aria-labelledby="run-findings-title"
        className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-5 py-3.5">
          <h2 id="run-findings-title" className="text-sm font-medium text-alabaster-100">
            Achados
          </h2>
          <span className="text-xs text-alabaster-400 tabular-nums">
            {findingsCount}
            {critCount > 0 ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-crit">{critCount} críticos</span>
              </>
            ) : null}
          </span>
        </header>

        {findings.length === 0 ? (
          <p className="px-5 py-8 text-sm text-alabaster-400">
            Esta varredura não produziu achados confirmados.
          </p>
        ) : (
          <ul className="fx-stagger divide-y divide-void-700/70">
            {findings.map((finding) => (
              <li
                key={finding.id}
                className="row-sweep flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-5 py-3.5"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <SeverityBadge severity={finding.severity} />
                  <div className="min-w-0">
                    <p className="truncate text-[13.5px] font-medium text-alabaster-100">
                      {finding.title}
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[10.5px] text-alabaster-400">
                      {finding.endpoint}
                    </p>
                  </div>
                </div>
                <ArrowLink
                  href={`/findings/${finding.id}` as Route}
                  className="active:scale-[0.98]"
                >
                  Abrir
                </ArrowLink>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="group overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-void-850/40 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-medium text-alabaster-100">
            Cobertura por estágio
          </span>
          <span className="flex items-center gap-2 font-mono text-[10.5px] text-alabaster-400 tabular-nums">
            {coverage.length} {coverage.length === 1 ? "estágio" : "estágios"}
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-(--motion-dur-2) group-open:rotate-180"
            >
              ▾
            </span>
          </span>
        </summary>

        {coverage.length === 0 ? (
          <p className="fx-open border-t border-void-700 px-5 py-5 text-sm text-alabaster-400">
            Sem registo de cobertura para esta varredura.
          </p>
        ) : (
          <ul className="fx-open divide-y divide-void-700/70 border-t border-void-700">
            {coverage.map((row) => {
              const label = readablePhase(row.stage, null).label;
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5"
                >
                  <span className="text-xs text-alabaster-300">{label}</span>
                  <span className="text-xs text-alabaster-400 tabular-nums">
                    {row.tested} testados
                    {row.skipped > 0 ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-warn">{row.skipped} saltados</span>
                      </>
                    ) : null}
                    {row.note ? (
                      <span className="ml-2 text-alabaster-400">{row.note}</span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </details>

      <p className="font-mono text-[10px] tracking-[0.04em] text-alabaster-400">
        run {shortId(run.id)}
        {run.finishedAt ? ` · fim ${formatDetected(run.finishedAt)}` : ""}
      </p>

      <DetailFx />
    </div>
  );
}
