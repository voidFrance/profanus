import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RefreshButton } from "@/app/(app)/_components/refresh-button";
import { isRunUnresponsive } from "@/lib/queries/shared";
import { RunStatus, StalledRunStatus } from "@/app/(app)/_components/status";
import { CallChip } from "@/components/ui/call-chip";
import { Icon } from "@/components/ui/icon";
import { DetailFx } from "@/components/fx/detail-fx";
import { ChainStrip, type ChainStep } from "@/app/(app)/runs/_components/chain-strip";
import { LiveCount } from "@/app/(app)/runs/_components/live-count";
import { FindingsLive } from "@/app/(app)/runs/[id]/findings-live";
import { RescanButton } from "@/app/(app)/runs/[id]/rescan-button";
import { LiveRefresh } from "@/app/(app)/runs/_components/live-refresh";
import { PhaseTimeline } from "@/app/(app)/runs/_components/phase-timeline";
import { TelemetryPanel } from "@/app/(app)/runs/_components/telemetry-panel";
import {
  PHASE_STATE_LABEL,
  buildTelemetry,
  formatMs,
  fullPipelinePhases,
  phaseDurationMs,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";
import { getSession } from "@/lib/auth";
import { formatDuration, formatUtc, shortId } from "@/lib/queries/format";
import { getRunDetail, runReportLinks } from "@/lib/queries/runs";
import { buttonClasses } from "@/components/ui/button";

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

  const { run, asset, phases, coverage, findings, findingsCount, critCount } = detail;
  const now = Date.now();
  const pending = run.state === "pending";
  const running = run.state === "running";
  const stalled = isRunUnresponsive(run.state, run.startedAt, now);
  const active = (running || pending) && !stalled;
  const pipeline = fullPipelinePhases(phases);
  const donePhases = pipeline.filter((phase) => phase.state === "done").length;
  const activePhase = pipeline.find((phase) => phase.state === "running");
  const activePhaseLabel = activePhase
    ? readablePhase(activePhase.name, activePhase.ordinal).label
    : null;
  const activeDetail =
    activePhase?.stepDetail &&
    activePhase.stepDetail.trim().toLowerCase() !== (activePhase.step ?? "").trim().toLowerCase()
      ? activePhase.stepDetail.trim()
      : null;

  const chainSteps: ChainStep[] = [
    {
      id: "alvo",
      label: "Alvo",
      state: asset.verifiedAt ? "done" : "pending",
      stateLabel: asset.verifiedAt ? "verificado" : "por verificar",
      duration: null,
    },
    ...pipeline.map((phase) => ({
      id: phase.id,
      label: readablePhase(phase.name, phase.ordinal).label,
      state: phase.state,
      stateLabel: stalled && phase.state === "running" ? "sem resposta" : PHASE_STATE_LABEL[phase.state],
      duration: phase.state === "pending" ? null : formatMs(phaseDurationMs(phase, now)),
    })),
  ];

  const telemetry = buildTelemetry(pipeline, now);
  const reportLinks = runReportLinks({
    runId: run.id,
    orgId: session.orgId,
    state: run.state,
    hasDelivery: detail.hasDelivery,
  });

  return (
    <div className="fx-stagger space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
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
            <LiveRefresh running={running && !stalled} pending={pending && !stalled} />
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {stalled ? (
            <StalledRunStatus startedAt={run.startedAt} />
          ) : running ? (
            <CallChip
              status="running"
              name="varredura"
              argument={activePhaseLabel ?? undefined}
              progress={pipeline.length ? donePhases / pipeline.length : 0}
              startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
            />
          ) : (
            <RunStatus state={run.state} />
          )}
          <RefreshButton label="Atualizar detalhe do run" />
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-3">
        {reportLinks.downloadUrl ? (
          <a
            href={reportLinks.downloadUrl}
            download
            className={buttonClasses({ variant: "primary", size: "md" })}
          >
            Baixar laudo
          </a>
        ) : null}
        {reportLinks.portalPath ? (
          <a
            href={reportLinks.portalPath}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses({ variant: "outline", size: "md" })}
          >
            Link compartilhável do portal
          </a>
        ) : null}
        <RescanButton
          assetId={asset.id}
          profile={run.profile}
          disabled={active}
          variant={reportLinks.downloadUrl ? "outline" : "primary"}
        />
      </div>

      <ChainStrip steps={chainSteps} stalled={stalled} />

      {active ? (
        <div
          role="status"
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-3 border border-void-700 border-l-2 border-l-ember bg-void-900 px-4 py-3"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 animate-pulse bg-state-running motion-reduce:animate-none"
            />
            {pending ? (
              <p className="truncate font-mono text-micro text-alabaster-100">
                Aguardando o worker iniciar a varredura…
              </p>
            ) : activePhaseLabel ? (
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 font-mono text-micro text-alabaster-100">
                <span>
                  Executando <span className="font-medium text-alabaster-100">{activePhaseLabel}</span>
                </span>
                {activePhase?.step ? (
                  <>
                    <span aria-hidden="true" className="text-alabaster-400">·</span>
                    <span className="border border-void-700 bg-void-850 px-1.5 py-0.5 text-ember-text">
                      {activePhase.step}
                    </span>
                  </>
                ) : null}
                {activeDetail ? (
                  <span className="min-w-0 truncate text-alabaster-300">
                    — {activeDetail}
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="truncate font-mono text-micro text-alabaster-100">
                Motor em execução — preparando próxima etapa…
              </p>
            )}
          </div>
          <span className="shrink-0 font-mono text-micro tabular-nums text-alabaster-400">
            Etapa {Math.min(donePhases + 1, pipeline.length)}/{pipeline.length}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <section aria-labelledby="phases-title" className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between gap-4">
            <h2 id="phases-title" className="text-body font-medium text-alabaster-100">
              Fases
            </h2>
            <span className="font-mono text-micro tabular-nums text-alabaster-400">
              <LiveCount value={donePhases} />/{pipeline.length}
            </span>
          </div>
          <PhaseTimeline phases={pipeline} now={now} stalled={stalled} />
        </section>

        <div className="lg:col-span-5">
          <TelemetryPanel lines={telemetry} live={active} />
        </div>
      </div>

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
            {active
              ? "Monitorando em tempo real — achados confirmados aparecerão aqui conforme forem validados."
              : "Esta varredura não produziu achados confirmados."}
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
