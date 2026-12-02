import Link from "next/link";
import type { Route } from "next";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { normalizeRunState } from "@/lib/queries/shared";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, RunStatus, SeverityBadge } from "@/app/(app)/_components/status";
import { CallChip } from "@/components/ui/call-chip";
import { KIND_LABEL } from "@/app/(app)/assets/labels";
import type { DashboardAsset, DashboardData, DashboardRun } from "../data";
import { SEVERITY_BAR, SEVERITY_LABEL } from "./sev";

interface DevViewProps {
  data: DashboardData;
  runningNow: number;
  targets: DashboardAsset[];
}

function LastRunPanel({ run }: { run: DashboardRun | null }) {
  return (
    <section
      aria-labelledby="last-run-title"
      className="frame"
    >
      <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
        <h2 id="last-run-title" className="text-body font-medium text-alabaster-100">
          Última varredura
        </h2>
        {run ? <ArrowLink href={`/runs/${run.id}` as Route}>Abrir varredura</ArrowLink> : null}
      </header>

      {run ? (
        <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {normalizeRunState(run.state) === "running" ? (
                <CallChip
                  status="running"
                  name="varredura"
                  startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
                />
              ) : (
                <RunStatus state={normalizeRunState(run.state)} />
              )}
              <span className="truncate font-mono text-body text-alabaster-100" title={run.assetValue}>
                {run.assetValue}
              </span>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-x-6 gap-y-1 text-right tabular-nums">
            <div>
              <dt className="font-mono text-micro uppercase text-alabaster-400">Início</dt>
              <dd className="whitespace-nowrap font-mono text-micro text-alabaster-100">{formatDetected(run.startedAt)}</dd>
            </div>
            <div>
              <dt className="font-mono text-micro uppercase text-alabaster-400">Duração</dt>
              <dd className="whitespace-nowrap font-mono text-micro text-alabaster-100">{formatDuration(run.startedAt, run.finishedAt)}</dd>
            </div>
            <div>
              <dt className="font-mono text-micro uppercase text-alabaster-400">Achados</dt>
              <dd className="whitespace-nowrap font-mono text-micro">
                <span className="text-alabaster-100">{run.findingsCount}</span>
                {run.critCount > 0 ? (
                  <span className="text-sev-critical"> · {run.critCount} crit.</span>
                ) : null}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="px-4 py-5 text-body text-alabaster-400">
          Ainda sem varreduras. A primeira começa depois de você confirmar a posse de um alvo.
        </p>
      )}
    </section>
  );
}

export function DevView({ data, runningNow, targets }: DevViewProps) {
  const hud: {
    href: Route;
    label: string;
    value: number;
    tone: string;
    note?: string;
  }[] = [
    {
      href: "/assets" as Route,
      label: "ALVOS",
      value: data.assetsTotal,
      tone: "text-alabaster-100",
      note: `(${data.verifiedCount} VERIFICADOS · ${data.pendingCount} PENDENTES)`,
    },
    { href: "/findings" as Route, label: "ACHADOS", value: data.openFindings, tone: "text-alabaster-100" },
    {
      href: "/findings?severidade=crit" as Route,
      label: "CRÍTICOS",
      value: data.critFindings,
      tone: data.critFindings > 0 ? "text-sev-critical" : "text-alabaster-100",
    },
    {
      href: "/runs" as Route,
      label: "EM CURSO",
      value: runningNow,
      tone: runningNow > 0 ? "text-state-running" : "text-alabaster-100",
    },
  ];

  return (
    <div className="space-y-5">
      <ul
        aria-label="Resumo da superfície"
        className="frame flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 font-mono text-micro font-medium text-alabaster-400"
      >
        {hud.map((item, index) => (
          <li key={item.label} className="flex items-center gap-3">
            {index > 0 && <span aria-hidden="true">/</span>}
            <Link
              href={item.href}
              className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
            >
              {item.label} <span className={`tabular-nums ${item.tone}`}>{item.value}</span>
              {item.note && <span className="tabular-nums"> {item.note}</span>}
            </Link>
          </li>
        ))}
      </ul>

      <section
        aria-labelledby="queue-title"
        className="frame"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
          <h2 id="queue-title" className="text-body font-medium text-alabaster-100">
            Fila de ação
          </h2>
          <ArrowLink href={"/findings?severidade=crit" as Route}>Ver críticos</ArrowLink>
        </header>

        {data.attention.length > 0 ? (
          <ul className="divide-y divide-void-700">
            {data.attention.map((finding) => (
              <li key={finding.id}>
                <Link
                  href={`/findings/${finding.id}` as Route}
                  className="group flex items-center gap-3 px-4 py-3 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
                >
                  <span aria-hidden="true" className={`h-8 w-[3px] shrink-0 ${SEVERITY_BAR.crit}`} />
                  <SeverityBadge severity="crit" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium text-alabaster-100">
                      {finding.title}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-micro text-alabaster-400">
                      {finding.assetValue}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-alabaster-400 transition-transform duration-(--motion-dur-2) ease-smooth group-hover-fine:translate-x-0.5">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-5 text-body text-alabaster-400">Nenhum achado crítico aberto.</p>
        )}
      </section>

      <LastRunPanel run={data.lastRun} />

      <section
        aria-labelledby="targets-title"
        className="frame"
      >
        <header className="flex items-center justify-between gap-4 border-b border-void-700 px-4 py-3">
          <h2 id="targets-title" className="text-body font-medium text-alabaster-100">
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
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-body text-alabaster-100" title={asset.value}>
                    {asset.value}
                  </span>
                  <span className="font-mono text-micro uppercase text-alabaster-400">
                    {KIND_LABEL[asset.kind] ?? asset.kind}
                  </span>
                  <OwnershipBadge verified={verified} />
                  {asset.maxSeverity ? (
                    <SeverityBadge severity={asset.maxSeverity} />
                  ) : (
                    <span className="text-micro text-alabaster-400">Sem achados</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
