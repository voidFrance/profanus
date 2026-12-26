import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { RerunButton } from "@/app/(app)/dashboard/_components/rerun-button";
import { isRunUnresponsive } from "@/lib/queries/shared";
import { RunStatus, StalledRunStatus } from "@/app/(app)/_components/status";
import { CallChip } from "@/components/ui/call-chip";
import { Icon } from "@/components/ui/icon";
import { DetailFx } from "@/components/fx/detail-fx";
import { ChainStrip, type ChainStep } from "@/app/(app)/runs/_components/chain-strip";
import { LiveCount } from "@/app/(app)/runs/_components/live-count";
import { FindingsLive } from "@/app/(app)/runs/[id]/findings-live";
import { FailureModalButton } from "@/app/(app)/runs/[id]/failure-modal";
import { ReportModalButton } from "@/app/(app)/runs/[id]/report-modal";
import { LiveRefresh } from "@/app/(app)/runs/_components/live-refresh";
import { PhaseTimeline } from "@/app/(app)/runs/_components/phase-timeline";
import { TelemetryPanel } from "@/app/(app)/runs/_components/telemetry-panel";
import {
  PHASE_STATE_LABEL,
  buildTelemetry,
  formatMs,
  fullPipelinePhases,
  phaseFaultCount,
  phaseWindows,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";
import { getSession } from "@/lib/auth";
import { formatDuration, formatUtc, shortId } from "@/lib/queries/format";
import { getRunDetail } from "@/lib/queries/runs";

export const metadata: Metadata = { title: "Run" };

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

  const { run, asset, phases, coverage, findings, findingsCount, critCount, failure, credit } = detail;
  const now = Date.now();
  const pipeline = fullPipelinePhases(phases);
  const donePhases = pipeline.filter((phase) => phase.state === "done").length;
  const running = run.state === "running";
  const pending = run.state === "pending";
  const stalled = isRunUnresponsive(run.state, run.startedAt, now);
  const activePhase = pipeline.find((phase) => phase.state === "running");

  const windows = phaseWindows(pipeline, run.startedAt, now);
  const chainSteps: ChainStep[] = [
    {
      id: "alvo",
      label: "Alvo",
      state: asset.verifiedAt ? "done" : "pending",
      stateLabel: asset.verifiedAt ? "verificado" : "por verificar",
      duration: null,
    },
    ...pipeline.map((phase) => {
      const faults = phaseFaultCount(phase);
      const withFaults = phase.state === "done" && faults > 0;
      return {
        id: phase.id,
        label: readablePhase(phase.name, phase.ordinal).label,
        state: withFaults ? "error" : phase.state,
        stateLabel: stalled && phase.state === "running"
          ? "sem resposta"
          : withFaults
            ? "com falhas"
            : PHASE_STATE_LABEL[phase.state],
        duration: phase.state === "pending" ? null : formatMs(windows.get(phase.id)?.ms ?? null),
      };
    }),
  ];

  const telemetry = buildTelemetry(pipeline, now, run.startedAt);

  return (
    <div className="fx-stagger space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <nav
            aria-label="Caminho"
            className="mb-3 flex items-center gap-2 font-mono text-micro uppercase text-alabaster-400"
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
          <h1 className="break-all text-balance font-display text-h2 uppercase text-alabaster-100">
            {asset.value}
          </h1>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 font-mono text-micro tabular-nums text-alabaster-400">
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
              <LiveCount value={findingsCount} /> {findingsCount === 1 ? "achado" : "achados"}
              {critCount > 0 ? (
                <span className="text-sev-critical"> · {critCount} críticos</span>
              ) : null}
            </span>
            <LiveRefresh running={(running || pending) && !stalled} />
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          {stalled ? (
            <StalledRunStatus startedAt={run.startedAt} />
          ) : running ? (
            <CallChip
              status="running"
              name="varredura"
              argument={activePhase ? readablePhase(activePhase.name, activePhase.ordinal).label : undefined}
              progress={pipeline.length ? donePhases / pipeline.length : 0}
              startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
            />
          ) : (
            <RunStatus state={run.state} />
          )}
          {run.state === "done" ? (
            <ReportModalButton runId={run.id} assetLabel={asset.value} />
          ) : null}
          {run.state === "error" ? (
            <FailureModalButton
              runId={run.id}
              assetLabel={asset.value}
              codes={failure?.codes ?? []}
              missingStages={failure?.missingStages ?? []}
              engineExitCode={failure?.engineExitCode ?? null}
              occurredAt={failure?.occurredAt ? failure.occurredAt.toISOString() : null}
              skippedUnits={Number(run.counters.coverage_skipped_total ?? 0)}
              totalSeconds={
                typeof run.counters.seconds_total === "number"
                  ? run.counters.seconds_total
                  : null
              }
              credit={
                credit
                  ? {
                      amount: credit.amount,
                      state: credit.state,
                      settledAt: credit.settledAt ? credit.settledAt.toISOString() : null,
                    }
                  : null
              }
            />
          ) : null}
          {run.state === "done" || run.state === "error" ? (
            <RerunButton assetId={run.assetId} retestOf={run.id} />
          ) : null}
          <RefreshButton label="Atualizar detalhe do run" />
        </div>
      </div>

      {run.state === "error" ? (
        <div className="flex flex-col gap-2 border border-void-700 border-t-2 border-t-sev-critical bg-void-950 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="font-mono text-micro font-semibold uppercase text-ember-text">
              {failure?.codes.includes("incomplete")
                ? "VARREDURA INCOMPLETA — PRAZO ESGOTADO"
                : "VARREDURA ENCERRADA COM FALHA"}
            </p>
            <p className="mt-1 text-body text-alabaster-300">
              {failure?.missingStages.length
                ? `Etapas não concluídas: ${failure.missingStages.map((s) => readablePhase(s, null).label).join(", ")}.`
                : "Consulte o diagnóstico da falha para ver os detalhes."}
              {credit?.state === "refunded" ? (
                <span className="ml-2 font-mono text-micro text-state-verified">
                  +{credit.amount} créditos devolvidos automaticamente.
                </span>
              ) : null}
            </p>
          </div>
        </div>
      ) : null}

      <ChainStrip steps={chainSteps} stalled={stalled} />

      <section aria-labelledby="phases-title" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="phases-title" className="text-body font-medium text-alabaster-100">
            Fases
          </h2>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            <LiveCount value={donePhases} />/{pipeline.length}
          </span>
        </div>
        <PhaseTimeline
          phases={pipeline}
          now={now}
          runStartedAt={run.startedAt}
          stalled={stalled}
          runFinished={run.state === "done" || run.state === "error"}
        />
      </section>

      <TelemetryPanel lines={telemetry} />

      <section aria-labelledby="run-findings-title" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="run-findings-title" className="text-body font-medium text-alabaster-100">
            Achados
          </h2>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            <LiveCount value={findingsCount} />
            {critCount > 0 ? (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-sev-critical">{critCount} críticos</span>
              </>
            ) : null}
          </span>
        </div>

        {findings.length === 0 ? (
          <p className="frame px-5 py-8 text-body text-alabaster-400">
            Esta varredura não produziu achados confirmados.
          </p>
        ) : (
          <FindingsLive findings={findings} />
        )}
      </section>

      <details className="group frame">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-3.5 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-800/40 [&::-webkit-details-marker]:hidden">
          <span className="text-body font-medium text-alabaster-100">Cobertura por estágio</span>
          <span className="flex items-center gap-2 font-mono text-micro tabular-nums text-alabaster-400">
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
          <p className="fx-open border-t border-void-700 px-5 py-5 text-body text-alabaster-400">
            Sem registro de cobertura para esta varredura.
          </p>
        ) : (
          <ul className="fx-open divide-y divide-void-700 border-t border-void-700">
            {coverage.map((row) => {
              const label = readablePhase(row.stage, null).label;
              return (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-2.5"
                >
                  <span className="text-micro text-alabaster-300">{label}</span>
                  <span className="text-micro tabular-nums text-alabaster-400">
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

      <p className="font-mono text-micro text-alabaster-400">
        run {shortId(run.id)}
        {run.finishedAt ? ` · fim ${formatUtc(run.finishedAt)}` : ""}
      </p>

      <DetailFx />
    </div>
  );
}
