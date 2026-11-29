import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { normalizeRunState } from "@/lib/queries/shared";
import { PageHeader } from "@/app/(app)/_components/page-header";
import { EmptyState } from "@/app/(app)/_components/console-states";
import { PrimaryLink, ArrowLink } from "@/app/(app)/_components/actions";
import { RunStatus, SeverityBadge } from "@/app/(app)/_components/status";
import { KIND_LABEL } from "@/app/(app)/assets/labels";
import { getFindingSeverityCounts } from "@/lib/queries/findings";
import { loadDashboard, type DashboardRun } from "./data";
import { SeverityBar } from "./severity-bar";

export const metadata = { title: "Painel" };

interface MetricCardProps {
  href: Route;
  label: string;
  value: number;
  note: string;
  tone?: string | undefined;
}

function MetricCard({ href, label, value, note, tone = "text-alabaster-100" }: MetricCardProps) {
  return (
    <Link
      href={href}
      className="surface-forged group flex flex-col rounded-[10px] border border-void-700 p-5 transition-[border-color,transform] duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-0.5 hover-fine:border-ember/40"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-alabaster-400">
          {label}
        </span>
        <span
          aria-hidden="true"
          className="text-alabaster-400 transition-transform duration-(--motion-dur-hover) ease-out group-hover-fine:translate-x-0.5"
        >
          →
        </span>
      </span>
      <span
        className={`mt-3 text-[32px] font-semibold leading-none tracking-[-0.03em] tabular-nums ${tone}`}
      >
        {value}
      </span>
      <span className="mt-2 text-xs leading-relaxed text-alabaster-400">{note}</span>
    </Link>
  );
}

function LastRunPanel({ run }: { run: DashboardRun | null }) {
  return (
    <section
      aria-labelledby="last-run-title"
      className="surface-forged overflow-hidden rounded-[10px] border border-void-700"
    >
      <div className="flex h-9 items-center gap-2 border-b border-void-700/80 bg-void-850/40 px-3.5">
        <span aria-hidden="true" className="flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-void-600" />
          <span className="size-2 rounded-full bg-void-600" />
          <span className="size-2 rounded-full bg-void-600" />
        </span>
        <h2
          id="last-run-title"
          className="ml-1 font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400"
        >
          profanus / runs
        </h2>
      </div>

      {run ? (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 px-5 py-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <RunStatus state={normalizeRunState(run.state)} />
              <span className="truncate text-base font-medium text-alabaster-100" title={run.assetValue}>
                {run.assetValue}
              </span>
            </div>
            <p className="mt-2 text-sm text-alabaster-400 tabular-nums">
              {formatDetected(run.startedAt)}
              <span aria-hidden="true"> · </span>
              {formatDuration(run.startedAt, run.finishedAt)}
              <span aria-hidden="true"> · </span>
              {run.findingsCount} {run.findingsCount === 1 ? "achado" : "achados"}
              {run.critCount > 0 ? (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="text-crit">{run.critCount} críticos</span>
                </>
              ) : null}
            </p>
          </div>
          <ArrowLink href={`/runs/${run.id}` as Route}>Abrir run</ArrowLink>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-5">
          <p className="text-sm text-alabaster-400">
            Ainda sem varreduras. A primeira arranca depois de confirmar a posse de um alvo.
          </p>
          <ArrowLink href="/assets">Ver alvos</ArrowLink>
        </div>
      )}
    </section>
  );
}

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  const [data, severityCounts] = await Promise.all([
    loadDashboard(session.orgId),
    getFindingSeverityCounts(session.orgId),
  ]);
  const recentAssets = data.assets.slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Painel"
        description="A superfície monitorizada e o que precisa de atenção agora."
        action={<PrimaryLink href={"/assets?novo=1" as Route}>Novo alvo</PrimaryLink>}
      />

      <section aria-label="Resumo" className="grid gap-3 sm:grid-cols-3">
        <MetricCard
          href="/assets"
          label="Alvos"
          value={data.assetsTotal}
          note={
            data.assetsTotal === 0
              ? "Nenhum alvo registado"
              : `${data.verifiedCount} ${data.verifiedCount === 1 ? "verificado" : "verificados"} · ${data.pendingCount} ${data.pendingCount === 1 ? "pendente" : "pendentes"}`
          }
        />
        <MetricCard
          href="/findings"
          label="Achados abertos"
          value={data.openFindings}
          note={
            data.openFindings === 0
              ? "Sem achados por corrigir"
              : "Confirmados com prova reproduzível"
          }
        />
        <MetricCard
          href={"/findings?severidade=crit" as Route}
          label="Críticos"
          value={data.critFindings}
          note={
            data.critFindings === 0
              ? "Nenhum crítico aberto"
              : "Exigem reprodução e correção"
          }
          tone={data.critFindings > 0 ? "text-crit" : undefined}
        />
      </section>

      <SeverityBar counts={severityCounts} />

      {data.attention.length > 0 ? (
        <section
          aria-labelledby="attention-title"
          className="surface-forged overflow-hidden rounded-[10px] border border-crit/40"
        >
          <header className="flex items-center justify-between gap-4 border-b border-void-700 px-5 py-3.5">
            <h2 id="attention-title" className="text-sm font-medium text-alabaster-100">
              Precisa de atenção
            </h2>
            <ArrowLink href={"/findings?severidade=crit" as Route}>Ver críticos</ArrowLink>
          </header>
          <ul className="divide-y divide-void-700/70">
            {data.attention.map((finding) => (
              <li
                key={finding.id}
                className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 py-3.5"
              >
                <div className="min-w-0">
                  <p className="line-clamp-2 text-[13.5px] font-medium text-alabaster-100">
                    {finding.title}
                  </p>
                  <p className="mt-1 truncate font-mono text-[11px] text-alabaster-400">
                    {finding.assetValue}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <SeverityBadge severity="crit" />
                  <ArrowLink href={`/findings/${finding.id}` as Route}>Abrir</ArrowLink>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <LastRunPanel run={data.lastRun} />

      {data.assetsTotal === 0 ? (
        <EmptyState
          title="Superfície vazia"
          description="Registe o primeiro domínio e publique o registo TXT para provar a posse antes da primeira varredura."
          action={<PrimaryLink href={"/assets?novo=1" as Route}>Registar alvo</PrimaryLink>}
        />
      ) : (
        <section
          aria-labelledby="assets-title"
          className="surface-forged overflow-hidden rounded-[10px] border border-void-700"
        >
          <header className="flex items-center justify-between gap-4 border-b border-void-700 px-5 py-3.5">
            <h2 id="assets-title" className="text-sm font-medium text-alabaster-100">
              Alvos
            </h2>
            <ArrowLink href="/assets">Ver todos</ArrowLink>
          </header>

          <ul className="divide-y divide-void-700/70">
            {recentAssets.map((asset) => {
              const verified = asset.verifiedAt !== null;
              return (
                <li
                  key={asset.id}
                  className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-5 py-3.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="truncate text-[13.5px] font-medium text-alabaster-100"
                      title={asset.value}
                    >
                      {asset.value}
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-alabaster-400">
                      {KIND_LABEL[asset.kind] ?? asset.kind}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1.5 text-xs text-alabaster-400">
                      <span
                        aria-hidden="true"
                        className={[
                          "size-1.5 rounded-full",
                          verified ? "bg-ok" : "bg-warn",
                        ].join(" ")}
                      />
                      {verified ? "Verificado" : "Pendente"}
                    </span>
                    {asset.maxSeverity ? (
                      <SeverityBadge severity={asset.maxSeverity} />
                    ) : (
                      <span className="text-xs text-alabaster-400">Sem achados</span>
                    )}
                    <ArrowLink href={`/assets/${asset.id}` as Route}>Abrir</ArrowLink>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
