import Link from "next/link";
import type { Route } from "next";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { RowKeyboard } from "@/app/(app)/_components/row-keyboard";
import type { DashboardData } from "../data";

function percent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

/** Frase em português simples, montada só a partir das contagens reais. */
function buildSummary(data: DashboardData, criticalAssets: number): string {
  if (data.assetsTotal === 0) {
    return "Nenhum alvo cadastrado. Registe um domínio para começar a medir a exposição.";
  }
  if (data.openFindings === 0) {
    return `Nenhum achado aberto em ${data.assetsTotal} ${plural(data.assetsTotal, "alvo", "alvos")}. ${data.pendingCount} ${plural(data.pendingCount, "alvo aguarda", "alvos aguardam")} prova de posse.`;
  }
  if (data.critFindings > 0) {
    const where =
      criticalAssets > 0
        ? ` em ${criticalAssets} ${plural(criticalAssets, "alvo", "alvos")}`
        : "";
    const noun = plural(data.critFindings, "achado crítico", "achados críticos");
    return `${data.critFindings} ${noun}${where} ${data.critFindings === 1 ? "exige" : "exigem"} correção imediata.`;
  }
  return `${data.openFindings} ${plural(data.openFindings, "achado aberto", "achados abertos")}, nenhum crítico. Os restantes seguem para triagem.`;
}

export function CeoView({ data }: { data: DashboardData }) {
  const total = data.openFindings;
  const critical = data.critFindings;
  const others = Math.max(0, total - critical);

  const atRisk = data.assets.filter(
    (asset) => asset.maxSeverity === "crit" || asset.maxSeverity === "high",
  );
  const criticalAssets = data.assets.filter((asset) => asset.maxSeverity === "crit").length;
  const verifiedPercent = percent(data.verifiedCount, data.assetsTotal);

  return (
    <RowKeyboard className="space-y-5">
      <p className="rounded-lg border border-border-hairline bg-surface-elevated px-4 py-4 text-[15px] leading-relaxed text-alabaster-100">
        {buildSummary(data, criticalAssets)}
      </p>

      <section
        aria-labelledby="exposure-title"
        className="rounded-lg border border-border-hairline bg-surface-elevated p-4 sm:p-5"
      >
        <header className="flex items-center justify-between gap-4">
          <h2 id="exposure-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
            Exposição atual
          </h2>
          <span className="font-mono text-xs tabular-nums text-alabaster-300">
            {total} abertos
          </span>
        </header>

        <div
          role="img"
          aria-label={`${critical} críticos e ${others} de outras severidades, ${total} achados abertos`}
          className="mt-4 flex h-3 w-full overflow-hidden rounded-[4px] border border-border-hairline bg-surface-subtle"
        >
          {total > 0 ? (
            <>
              <span
                aria-hidden="true"
                className="bg-sev-critical"
                style={{ flexGrow: critical, flexBasis: 0 }}
              />
              <span
                aria-hidden="true"
                className="bg-sev-high/70"
                style={{ flexGrow: others, flexBasis: 0 }}
              />
            </>
          ) : null}
        </div>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          <li className="flex items-center justify-between gap-3 rounded-[6px] border border-border-hairline px-3 py-2.5">
            <span className="flex items-center gap-2 text-[13px] text-alabaster-200">
              <span aria-hidden="true" className="size-2 rounded-[1px] bg-sev-critical" />
              Crítica
            </span>
            <span className="font-mono text-[13px] tabular-nums text-alabaster-100">
              {critical}
              <span className="text-alabaster-400"> · {percent(critical, total)}%</span>
            </span>
          </li>
          <li className="flex items-center justify-between gap-3 rounded-[6px] border border-border-hairline px-3 py-2.5">
            <span className="flex items-center gap-2 text-[13px] text-alabaster-200">
              <span aria-hidden="true" className="size-2 rounded-[1px] bg-sev-high/70" />
              Demais severidades
            </span>
            <span className="font-mono text-[13px] tabular-nums text-alabaster-100">
              {others}
              <span className="text-alabaster-400"> · {percent(others, total)}%</span>
            </span>
          </li>
        </ul>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section
          aria-labelledby="risk-title"
          className="rounded-lg border border-border-hairline bg-surface-elevated p-4 sm:p-5"
        >
          <header className="flex items-center justify-between gap-4">
            <h2 id="risk-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
              Alvos em risco
            </h2>
            <span className="font-mono text-xs tabular-nums text-alabaster-300">
              {atRisk.length} de {data.assetsTotal}
            </span>
          </header>
          {atRisk.length > 0 ? (
            <ul className="mt-3 divide-y divide-border-hairline/70">
              {atRisk.map((asset) => (
                <li key={asset.id}>
                  <Link
                    data-row-link
                    href={`/assets/${asset.id}` as Route}
                    className="flex items-center justify-between gap-3 py-2.5 transition-colors duration-(--motion-dur-1) ease-out hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
                  >
                    <span className="min-w-0 truncate font-mono text-[13px] text-alabaster-100">
                      {asset.value}
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] uppercase tracking-[0.12em] text-alabaster-400">
                      {asset.maxSeverity === "crit" ? "Crítica" : "Alta"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-alabaster-400">Nenhum alvo com severidade crítica ou alta.</p>
          )}
        </section>

        <section
          aria-labelledby="coverage-title"
          className="rounded-lg border border-border-hairline bg-surface-elevated p-4 sm:p-5"
        >
          <header className="flex items-center justify-between gap-4">
            <h2 id="coverage-title" className="font-mono text-[10.5px] uppercase tracking-[0.14em] text-alabaster-400">
              Cobertura
            </h2>
            <ArrowLink href="/assets">Ver alvos</ArrowLink>
          </header>
          <p className="mt-3 text-[28px] font-semibold leading-none tracking-tight tabular-nums text-alabaster-100">
            {verifiedPercent}%
          </p>
          <p className="mt-2 text-sm text-alabaster-400 tabular-nums">
            {data.verifiedCount} de {data.assetsTotal} {plural(data.assetsTotal, "alvo verificado", "alvos verificados")}
            {data.pendingCount > 0 ? ` · ${data.pendingCount} pendentes` : ""}
          </p>
          <div aria-hidden="true" className="mt-4 flex h-1.5 w-full overflow-hidden rounded-[2px] bg-surface-subtle">
            <span className="bg-state-verified" style={{ flexGrow: data.verifiedCount, flexBasis: 0 }} />
            <span className="bg-state-running/60" style={{ flexGrow: data.pendingCount, flexBasis: 0 }} />
          </div>
        </section>
      </div>
    </RowKeyboard>
  );
}
