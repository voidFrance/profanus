import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { PhaseStatus, RunStatus, SeverityBadge } from "@/app/(app)/_components/status";
import { Icon } from "@/components/ui/icon";
import { DetailFx } from "@/components/fx/detail-fx";
import { ChainStrip, type ChainStep } from "@/app/(app)/runs/_components/chain-strip";
import { LiveRefresh } from "@/app/(app)/runs/_components/live-refresh";
import { PhaseTimeline } from "@/app/(app)/runs/_components/phase-timeline";
import { TelemetryPanel } from "@/app/(app)/runs/_components/telemetry-panel";
import {
  PHASE_STATE_LABEL,
  buildTelemetry,
  formatMs,
  phaseDurationMs,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";
import { getSession } from "@/lib/auth";
import { formatDuration, formatUtc, shortId } from "@/lib/queries/format";
import { getRunDetail } from "@/lib/queries/runs";
import type { FindingSeverity } from "@/lib/queries/shared";

export const metadata: Metadata = { title: "Run" };

const SEVERITY_BAR: Record<FindingSeverity, string> = {
  crit: "bg-sev-critical",
  high: "bg-sev-high",
  med: "bg-sev-medium",
  low: "bg-sev-low",
};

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
  const now = Date.now();
  const donePhases = phases.filter((phase) => phase.state === "done").length;
  const running = run.state === "running";

  const chainSteps: ChainStep[] = [
    {
      id: "alvo",
      label: "Alvo",
      state: asset.verifiedAt ? "done" : "pending",
      stateLabel: asset.verifiedAt ? "verificado" : "por verificar",
      duration: null,
    },
    ...phases.map((phase) => ({
      id: phase.id,
      label: readablePhase(phase.name, phase.ordinal).label,
      state: phase.state,
      stateLabel: PHASE_STATE_LABEL[phase.state],
      duration: formatMs(phaseDurationMs(phase, now)),
    })),
  ];

  const telemetry = buildTelemetry(phases, now);

  return (
    <div className="fx-stagger space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <nav
            aria-label="Caminho"
            className="mb-3 flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-alabaster-400"
          >
            <Link
              href="/runs"
              className="transition-colors duration-(--motion-dur-2) hover-fine:text-alabaster-100"
            >
              Varreduras
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page" className="text-alabaster-300">
              {shortId(run.id)}
            </span>
          </nav>
          <h1 className="break-all text-balance text-2xl font-semibold tracking-[-0.025em] text-alabaster-100 sm:text-[30px] sm:leading-tight">
            {asset.value}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-[11px] tabular-nums text-alabaster-400">
            <span>
              início <span className="text-alabaster-100">{formatUtc(run.startedAt)}</span>
            </span>
            <span>
              duração{" "}
              <span className="text-alabaster-100">
                {formatDuration(run.startedAt, run.finishedAt)}
              </span>
            </span>
            <span className="text-alabaster-100">
              {findingsCount} {findingsCount === 1 ? "achado" : "achados"}
              {critCount > 0 ? (
                <span className="text-sev-critical"> · {critCount} críticos</span>
              ) : null}
            </span>
            <LiveRefresh running={running} />
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <RunStatus state={run.state} />
          <RefreshButton label="Atualizar detalhe do run" />
        </div>
      </div>

      <ChainStrip steps={chainSteps} />

      <section aria-labelledby="phases-title" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="phases-title" className="text-sm font-medium text-alabaster-100">
            Fases
          </h2>
          <span className="font-mono text-[10.5px] tabular-nums text-alabaster-400">
            {donePhases}/{phases.length}
          </span>
        </div>
        {phases.length === 0 ? (
          <p className="rounded-[8px] border border-border-hairline bg-surface-elevated px-5 py-8 text-sm text-alabaster-400">
            O motor ainda não reportou fases para esta varredura.
          </p>
        ) : (
          <PhaseTimeline phases={phases} now={now} />
        )}
      </section>

      <TelemetryPanel lines={telemetry} />

      <section aria-labelledby="run-findings-title" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="run-findings-title" className="text-sm font-medium text-alabaster-100">
            Achados
          </h2>
          <span className="font-mono text-[10.5px] tabular-nums text-alabaster-400">
            {findingsCount}
            {critCount > 0 ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-sev-critical">{critCount} críticos</span>
              </>
            ) : null}
          </span>
        </div>

        {findings.length === 0 ? (
          <p className="rounded-[8px] border border-border-hairline bg-surface-elevated px-5 py-8 text-sm text-alabaster-400">
            Esta varredura não produziu achados confirmados.
          </p>
        ) : (
          <ul className="fx-stagger divide-y divide-border-hairline overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
            {findings.map((finding) => (
              <li key={finding.id}>
                <Link
                  href={`/findings/${finding.id}` as Route}
                  className="group flex items-center gap-3 px-4 py-2.5 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-surface-interactive focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember"
                >
                  <span
                    aria-hidden="true"
                    className={`h-8 w-[3px] shrink-0 rounded-full ${SEVERITY_BAR[finding.severity]}`}
                  />
                  <SeverityBadge severity={finding.severity} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-alabaster-100">
                      {finding.title}
                    </span>
                    <span className="block truncate font-mono text-[10.5px] text-alabaster-400">
                      {finding.endpoint}
                    </span>
                  </span>
                  <Icon
                    name="arrow-right"
                    className="size-3.5 shrink-0 text-alabaster-400 transition-transform duration-(--motion-dur-2) ease-out group-hover-fine:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <details className="group overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-surface-interactive/40 [&::-webkit-details-marker]:hidden">
          <span className="text-sm font-medium text-alabaster-100">Cobertura por estágio</span>
          <span className="flex items-center gap-2 font-mono text-[10.5px] tabular-nums text-alabaster-400">
            {coverage.length} {coverage.length === 1 ? "estágio" : "estágios"}
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-(--motion-dur-2) group-open:rotate-180"
            >
              <Icon name="chevron-down" className="size-3.5" />
            </span>
          </span>
        </summary>

        {coverage.length === 0 ? (
          <p className="fx-open border-t border-border-hairline px-5 py-5 text-sm text-alabaster-400">
            Sem registro de cobertura para esta varredura.
          </p>
        ) : (
          <ul className="fx-open divide-y divide-border-hairline border-t border-border-hairline">
            {coverage.map((row) => {
              const label = readablePhase(row.stage, null).label;
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5"
                >
                  <span className="text-xs text-alabaster-300">{label}</span>
                  <span className="text-xs tabular-nums text-alabaster-400">
                    {row.tested} testados
                    {row.skipped > 0 ? (
                      <>
                        <span aria-hidden="true"> · </span>
                        <span className="text-state-running">{row.skipped} saltados</span>
                      </>
                    ) : null}
                    {row.note ? <span className="ml-2 text-alabaster-400">{row.note}</span> : null}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </details>

      <p className="font-mono text-[10px] tracking-[0.04em] text-alabaster-400">
        run {shortId(run.id)}
        {run.finishedAt ? ` · fim ${formatUtc(run.finishedAt)}` : ""}
      </p>

      <DetailFx />
    </div>
  );
}
