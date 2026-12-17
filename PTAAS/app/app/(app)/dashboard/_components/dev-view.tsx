import Link from "next/link";
import type { Route } from "next";
import { formatAge, formatDetected, formatDuration } from "@/lib/queries/format";
import { isRunUnresponsive, normalizeRunState } from "@/lib/queries/shared";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, RunStatus, SeverityBadge, StalledRunStatus } from "@/app/(app)/_components/status";
import { CallChip } from "@/components/ui/call-chip";
import { SeverityGlyph, StatusGlyph } from "@/components/ui/status-mark";
import { RerunButton } from "./rerun-button";
import { RunsTable } from "@/app/(app)/runs/_components/runs-table";
import { KIND_LABEL } from "@/app/(app)/assets/labels";
import type { DashboardAsset, DashboardData, DashboardRun } from "../data";

interface DevViewProps {
  data: DashboardData;
  runningNow: number;
  targets: DashboardAsset[];
}

/** Falha da última varredura: o único alerta da página, acima dos números que ela põe em dúvida. */
function FailedRunAlert({ run }: { run: DashboardRun }) {
  return (
    <section aria-labelledby="failed-run-title" className="frame frame-alert bg-sev-critical/8">
      <div className="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0 space-y-2">
          <h2 id="failed-run-title" className="flex items-center gap-2 text-h3 font-semibold text-alabaster-100">
            <StatusGlyph kind="error" />
            A última varredura falhou
          </h2>
          <p className="flex flex-wrap gap-x-2 font-mono text-micro tracking-normal tabular-nums text-alabaster-300">
            <span className="min-w-0 max-w-full truncate" title={run.assetValue}>{run.assetValue}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">{formatDetected(run.startedAt)}</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">parou após {formatDuration(run.startedAt, run.finishedAt)}</span>
          </p>
          <p className="text-body text-alabaster-300">
            Nenhum achado desta varredura entrou nos números abaixo.{" "}
            <ArrowLink href={`/runs/${run.id}` as Route}>Ver onde parou</ArrowLink>
          </p>
        </div>
        <RerunButton assetId={run.assetId} retestOf={run.id} />
      </div>
    </section>
  );
}

function LastRunPanel({ run }: { run: DashboardRun }) {
  const state = normalizeRunState(run.state);
  return (
    <section aria-labelledby="last-run-title" className="frame frame-square">
      <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
        <h2 id="last-run-title" className="text-h3 font-semibold text-alabaster-100">
          Última varredura
        </h2>
        <ArrowLink href={`/runs/${run.id}` as Route}>Abrir varredura</ArrowLink>
      </header>

      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          {state && isRunUnresponsive(state, run.startedAt, Date.now()) ? (
            <StalledRunStatus startedAt={run.startedAt} />
          ) : state === "running" ? (
            <CallChip
              status="running"
              name="varredura"
              startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
            />
          ) : (
            <RunStatus state={state ?? "pending"} />
          )}
          <span className="min-w-0 truncate font-mono text-body text-alabaster-100" title={run.assetValue}>
            {run.assetValue}
          </span>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3 tabular-nums">
          <div>
            <dt className="font-mono text-micro uppercase text-alabaster-400">Início</dt>
            <dd className="mt-1 whitespace-nowrap font-mono text-body text-alabaster-100">{formatDetected(run.startedAt)}</dd>
          </div>
          <div>
            <dt className="font-mono text-micro uppercase text-alabaster-400">Duração</dt>
            <dd className="mt-1 whitespace-nowrap font-mono text-body text-alabaster-100">{formatDuration(run.startedAt, run.finishedAt)}</dd>
          </div>
          <div>
            <dt className="font-mono text-micro uppercase text-alabaster-400">Achados</dt>
            <dd className="mt-1 whitespace-nowrap font-mono text-body text-alabaster-100">
              {run.findingsCount}
              {run.critCount > 0 ? <span className="text-sev-critical"> · {run.critCount} crit.</span> : null}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}

export function DevView({ data, runningNow, targets }: DevViewProps) {
  const lastRunFailed = data.lastRun !== null && normalizeRunState(data.lastRun.state) === "error";
  const now = Date.now();
  const hud: {
    href: Route;
    label: string;
    value: number;
    tone: string;
    alert?: boolean;
    note: string;
  }[] = [
    {
      href: "/assets" as Route,
      label: "ALVOS",
      value: data.assetsTotal,
      tone: "text-alabaster-100",
      note:
        data.pendingCount > 0
          ? `${data.pendingCount} ${plural(data.pendingCount, "aguarda", "aguardam")} posse`
          : data.assetsTotal > 0
            ? "todos verificados"
            : "nenhum cadastrado",
    },
    {
      href: "/findings" as Route,
      label: "ACHADOS",
      value: data.openFindings,
      tone: "text-alabaster-100",
      note: data.openFindings > 0 ? "em aberto" : "nada em aberto",
    },
    {
      href: "/findings?severidade=crit" as Route,
      label: "CRÍTICOS",
      value: data.critFindings,
      tone: data.critFindings > 0 ? "text-sev-critical" : "text-alabaster-100",
      alert: data.critFindings > 0,
      note: data.critFindings > 0 ? "corrigir primeiro" : "nenhum em aberto",
    },
    {
      href: "/runs" as Route,
      label: "EM CURSO",
      value: runningNow,
      tone: runningNow > 0 ? "text-state-running" : "text-alabaster-100",
      note: runningNow > 0 ? plural(runningNow, "varredura ativa", "varreduras ativas") : "nenhuma ativa",
    },
  ];

  return (
    <div className="pf-dashboard space-y-5">
      {lastRunFailed && data.lastRun ? <FailedRunAlert run={data.lastRun} /> : null}

      <ul aria-label="Resumo da superfície" className="frame frame-square grid grid-cols-2 overflow-hidden sm:grid-cols-4">
        {hud.map((item, index) => (
          <li
            key={item.label}
            className={[
              "border-void-700",
              item.alert ? "bg-sev-critical/8" : "",
              index % 2 === 1 ? "border-l" : "",
              index >= 2 ? "border-t sm:border-t-0" : "",
              index === 2 ? "sm:border-l" : "",
            ].join(" ")}
          >
            <Link
              href={item.href}
              className="flex h-full flex-col items-start justify-start gap-3 p-4 text-left sm:p-5 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 active:bg-void-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
            >
              {/* Ordem de leitura de um indicador: o quê, quanto, o que significa. Mesmas três linhas em todos. */}
              <span className={`font-mono text-micro tracking-normal ${item.alert ? "text-sev-critical" : "text-alabaster-300"}`}>{item.label}</span>
              <span className={`my-1 max-w-full wrap-anywhere font-text text-h2 font-semibold leading-none tabular-nums [text-box:trim-both_cap_alphabetic] ${item.tone}`}>
                {item.value}
              </span>
              <span className={`text-micro tracking-normal tabular-nums ${item.alert ? "text-sev-critical/80" : "text-alabaster-400"}`}>
                {item.note}
              </span>
            </Link>
          </li>
        ))}
      </ul>

      <div className="pf-dashboard-priority">
        <section
          aria-labelledby="queue-title"
          className={`frame ${data.attention.length > 0 ? "" : "frame-square"}`}
        >
          <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
            <h2 id="queue-title" className="text-h3 font-semibold text-alabaster-100">
              Fila de ação
            </h2>
            {data.critFindings > 0 ? (
              <ArrowLink href={"/findings?severidade=crit" as Route}>Ver críticos</ArrowLink>
            ) : (
              <ArrowLink href="/findings">Ver achados</ArrowLink>
            )}
          </header>

          {data.attention.length > 0 ? (
            <ul className="divide-y divide-void-700">
              {data.attention.map((finding) => (
                <li key={finding.id}>
                  <Link
                    href={`/findings/${finding.id}` as Route}
                    className="group flex items-center gap-3 px-4 py-3 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 active:bg-void-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
                  >
                    <SeverityGlyph kind="crit" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 wrap-anywhere text-pretty text-body font-medium text-alabaster-100">
                        {finding.title}
                      </span>
                      <span
                        title={finding.assetValue}
                        className="mt-2 block truncate font-mono text-micro tracking-normal text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-smooth group-hover-fine:text-alabaster-100 group-focus-visible:text-alabaster-100"
                      >
                        {finding.assetValue}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-micro tracking-normal tabular-nums text-alabaster-400">
                      <time dateTime={new Date(finding.detectedAt).toISOString()}>{formatAge(finding.detectedAt, now)}</time>
                    </span>
                    <span
                      aria-hidden="true"
                      className="text-alabaster-400 transition-[translate,color] duration-(--motion-dur-2) ease-smooth group-hover-fine:translate-x-1 group-hover-fine:text-alabaster-100 group-focus-visible:translate-x-1 group-focus-visible:text-alabaster-100 motion-reduce:transition-colors motion-reduce:group-hover-fine:translate-x-0 motion-reduce:group-focus-visible:translate-x-0"
                    >
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-4 py-5 text-body text-alabaster-400">
              {!data.lastRun && !data.openFindings
                ? data.verifiedCount > 0
                  ? "A posse foi confirmada. A equipe agendará a primeira varredura."
                  : "Confirme a posse de um alvo para que a equipe possa agendar a primeira varredura."
                : "Nenhum achado crítico aberto."}
            </p>
          )}
        </section>

        {!lastRunFailed && data.lastRun ? <LastRunPanel run={data.lastRun} /> : null}
      </div>

      <section
        aria-labelledby="targets-title"
        className="frame frame-square"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
          <h2 id="targets-title" className="text-h3 font-semibold text-alabaster-100">
            Alvos
          </h2>
          <ArrowLink href="/assets">Ver todos</ArrowLink>
        </header>
        <ul className="divide-y divide-void-700">
          {targets.map((asset) => {
            const verified = asset.verifiedAt !== null;
            return (
              <li key={asset.id}>
                <Link
                  href={`/assets/${asset.id}` as Route}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 active:bg-void-800 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
                >
                  <span className="min-w-0 basis-full truncate font-mono text-body sm:flex-1 text-alabaster-100" title={asset.value}>
                    {asset.value}
                  </span>
                  <span className="hidden font-mono text-micro uppercase text-alabaster-400 sm:inline">
                    {KIND_LABEL[asset.kind] ?? asset.kind}
                  </span>
                  <OwnershipBadge verified={verified} compact />
                  {asset.maxSeverity ? (
                    <SeverityBadge severity={asset.maxSeverity} />
                  ) : (
                    <span className="text-micro tracking-normal text-alabaster-400">Sem achados</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {data.recentRuns.length > 0 ? (
        <section aria-labelledby="dev-runs-title" className="space-y-4">
          <header className="flex items-center justify-between gap-4">
            <h2 id="dev-runs-title" className="text-h3 font-semibold text-alabaster-100">
              Últimas varreduras
            </h2>
            <ArrowLink href="/runs">Ver todas</ArrowLink>
          </header>
          <div className="mt-3">
            <RunsTable runs={data.recentRuns} now={now} variant="compact" />
          </div>
        </section>
      ) : null}
    </div>
  );
}
