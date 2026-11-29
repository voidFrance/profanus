import Link from "next/link";
import type { Route } from "next";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { normalizeRunState } from "@/lib/queries/shared";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { OwnershipBadge, RunStatus } from "@/app/(app)/_components/status";
import { RowKeyboard } from "@/app/(app)/_components/row-keyboard";
import { Badge } from "@/components/ui/badge";
import { KIND_LABEL } from "@/app/(app)/assets/labels";
import type { DashboardAsset, DashboardData, DashboardRun } from "../data";
import { SEVERITY_BAR, SEVERITY_LABEL } from "./sev";

interface DevViewProps {
  data: DashboardData;
  runningNow: number;
  targets: DashboardAsset[];
}

function MetricCell({
  href,
  label,
  value,
  note,
  tone,
}: {
  href: Route;
  label: string;
  value: number;
  note: string;
  tone?: string | undefined;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 bg-surface-elevated px-4 py-4 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember"
    >
      <span className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
        {label}
      </span>
      <span
        className={`text-[28px] font-semibold leading-none tracking-tight tabular-nums ${tone ?? "text-alabaster-100"}`}
      >
        {value}
      </span>
      <span className="text-xs leading-relaxed text-alabaster-400">{note}</span>
    </Link>
  );
}

function LastRunPanel({ run }: { run: DashboardRun | null }) {
  return (
    <section
      aria-labelledby="last-run-title"
      className="rounded-lg border border-border-hairline bg-surface-elevated"
    >
      <header className="flex items-center justify-between gap-4 border-b border-border-hairline px-4 py-3">
        <h2 id="last-run-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
          Última varredura
        </h2>
        {run ? <ArrowLink href={`/runs/${run.id}` as Route}>Abrir varredura</ArrowLink> : null}
      </header>

      {run ? (
        <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <RunStatus state={normalizeRunState(run.state)} />
              <span className="truncate font-mono text-[13px] text-alabaster-100" title={run.assetValue}>
                {run.assetValue}
              </span>
            </div>
          </div>
          <dl className="grid grid-cols-3 gap-x-6 gap-y-1 text-right tabular-nums">
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">Início</dt>
              <dd className="whitespace-nowrap font-mono text-xs text-alabaster-200">{formatDetected(run.startedAt)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">Duração</dt>
              <dd className="whitespace-nowrap font-mono text-xs text-alabaster-200">{formatDuration(run.startedAt, run.finishedAt)}</dd>
            </div>
            <div>
              <dt className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">Achados</dt>
              <dd className="whitespace-nowrap font-mono text-xs">
                <span className="text-alabaster-100">{run.findingsCount}</span>
                {run.critCount > 0 ? (
                  <span className="text-sev-critical"> · {run.critCount} crit.</span>
                ) : null}
              </dd>
            </div>
          </dl>
        </div>
      ) : (
        <p className="px-4 py-5 text-sm text-alabaster-400">
          Ainda sem varreduras. A primeira arranca depois de confirmar a posse de um alvo.
        </p>
      )}
    </section>
  );
}

export function DevView({ data, runningNow, targets }: DevViewProps) {
  const cells = [
    {
      href: "/assets" as Route,
      label: "Alvos",
      value: data.assetsTotal,
      note: `${data.verifiedCount} verificados · ${data.pendingCount} pendentes`,
    },
    {
      href: "/findings" as Route,
      label: "Achados abertos",
      value: data.openFindings,
      note: data.openFindings === 0 ? "Sem achados por corrigir" : "Com prova reproduzível",
    },
    {
      href: "/findings?severidade=crit" as Route,
      label: "Críticos",
      value: data.critFindings,
      note: data.critFindings === 0 ? "Nenhum crítico aberto" : "Exigem correção",
      tone: data.critFindings > 0 ? "text-sev-critical" : undefined,
    },
    {
      href: "/runs" as Route,
      label: "Varreduras em curso",
      value: runningNow,
      note: runningNow > 0 ? "A mais recente está a correr" : "Nenhuma a correr agora",
      tone: runningNow > 0 ? "text-state-running" : undefined,
    },
  ];

  return (
    <RowKeyboard className="space-y-5">
      <section
        aria-label="Resumo"
        className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-hairline bg-border-hairline lg:grid-cols-4"
      >
        {cells.map((cell) => (
          <MetricCell key={cell.label} {...cell} />
        ))}
      </section>

      <section
        aria-labelledby="queue-title"
        className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated"
      >
        <header className="flex items-center justify-between gap-4 border-b border-border-hairline px-4 py-3">
          <h2 id="queue-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Fila de ação
          </h2>
          <ArrowLink href={"/findings?severidade=crit" as Route}>Ver críticos</ArrowLink>
        </header>

        {data.attention.length > 0 ? (
          <ul className="divide-y divide-border-hairline/70">
            {data.attention.map((finding) => (
              <li key={finding.id}>
                <Link
                  data-row-link
                  href={`/findings/${finding.id}` as Route}
                  className="group flex items-center gap-3 px-4 py-3 transition-colors duration-(--motion-dur-1) ease-out hover-fine:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember"
                >
                  <span aria-hidden="true" className={`h-8 w-[3px] shrink-0 rounded-[1px] ${SEVERITY_BAR.crit}`} />
                  <Badge severity="crit">{SEVERITY_LABEL.crit}</Badge>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-alabaster-100">
                      {finding.title}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-alabaster-400">
                      {finding.assetValue}
                    </span>
                  </span>
                  <span aria-hidden="true" className="text-alabaster-400 transition-transform duration-(--motion-dur-2) ease-out group-hover-fine:translate-x-0.5">
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-4 py-5 text-sm text-alabaster-400">Nenhum achado crítico aberto.</p>
        )}
      </section>

      <LastRunPanel run={data.lastRun} />

      <section
        aria-labelledby="targets-title"
        className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated"
      >
        <header className="flex items-center justify-between gap-4 border-b border-border-hairline px-4 py-3">
          <h2 id="targets-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Alvos
          </h2>
          <ArrowLink href="/assets">Ver todos</ArrowLink>
        </header>
        <ul className="divide-y divide-border-hairline/70">
          {targets.map((asset) => {
            const verified = asset.verifiedAt !== null;
            return (
              <li key={asset.id}>
                <Link
                  data-row-link
                  href={`/assets/${asset.id}` as Route}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 transition-colors duration-(--motion-dur-1) ease-out hover-fine:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember"
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-alabaster-100" title={asset.value}>
                    {asset.value}
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">
                    {KIND_LABEL[asset.kind] ?? asset.kind}
                  </span>
                  <OwnershipBadge verified={verified} />
                  {asset.maxSeverity ? (
                    <Badge severity={asset.maxSeverity}>{SEVERITY_LABEL[asset.maxSeverity]}</Badge>
                  ) : (
                    <span className="text-xs text-alabaster-400">Sem achados</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </RowKeyboard>
  );
}
