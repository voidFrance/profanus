import Link from "next/link";
import type { Route } from "next";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { SeverityBadge } from "@/app/(app)/_components/status";
import type { DashboardData } from "../data";
import type { SeverityCounts } from "@/lib/queries/shared";
import { NumberTicker } from "@/components/vendor/number-ticker";
import { STAGGER } from "@/lib/motion";

const SEGMENTS = [
  { key: "crit", label: "Crítica", bar: "bg-sev-critical" },
  { key: "high", label: "Alta", bar: "bg-sev-high" },
  { key: "med", label: "Média", bar: "bg-sev-medium" },
  { key: "low", label: "Baixa", bar: "bg-sev-low" },
] as const;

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
    return "Nenhum alvo cadastrado. Cadastre um domínio para começar a medir a exposição.";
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

export function CeoView({ data, counts }: { data: DashboardData; counts: SeverityCounts }) {
  const total = counts.total;

  const atRisk = data.assets.filter(
    (asset) => asset.maxSeverity === "crit" || asset.maxSeverity === "high",
  );
  const criticalAssets = data.assets.filter((asset) => asset.maxSeverity === "crit").length;
  const verifiedPercent = percent(data.verifiedCount, data.assetsTotal);

  return (
    <div className="space-y-5">
      <p className="frame text-pretty px-4 py-4 text-h3 font-semibold text-alabaster-100 sm:px-5">
        {buildSummary(data, criticalAssets)}
      </p>

      <section
        aria-labelledby="exposure-title"
        className="frame p-4 sm:p-5"
      >
        <header className="flex items-center justify-between gap-4">
          <h2 id="exposure-title" className="text-h3 font-semibold text-alabaster-100">
            Exposição atual
          </h2>
          <span className="font-mono text-micro tracking-normal tabular-nums text-alabaster-300">
            {total} abertos
          </span>
        </header>

        <div
          role="img"
          aria-label={`${SEGMENTS.map((seg) => `${counts[seg.key]} ${seg.label.toLowerCase()}`).join(", ")}; ${total} achados abertos`}
          className="mt-4 flex h-3 w-full gap-px overflow-hidden border border-void-700 bg-void-850"
        >
          {SEGMENTS.map((seg) =>
            counts[seg.key] > 0 ? (
              <span
                key={seg.key}
                aria-hidden="true"
                className={seg.bar}
                style={{ flexGrow: counts[seg.key], flexBasis: 0 }}
              />
            ) : null,
          )}
        </div>

        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {SEGMENTS.map((seg, index) => (
            <li
              key={seg.key}
              className="flex items-center justify-between gap-3 border border-void-700 px-3 py-2.5"
            >
              <span className="flex items-center gap-2 text-body text-alabaster-100">
                <span aria-hidden="true" className={`size-2 ${seg.bar}`} />
                {seg.label}
              </span>
              <span className="font-mono text-body tabular-nums text-alabaster-100">
                <NumberTicker value={counts[seg.key]} delay={index * STAGGER} />
                <span className="text-alabaster-400"> · {percent(counts[seg.key], total)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <section
          aria-labelledby="risk-title"
          className="frame p-4 sm:p-5"
        >
          <header className="flex items-center justify-between gap-4">
            <h2 id="risk-title" className="text-h3 font-semibold text-alabaster-100">
              Alvos em risco
            </h2>
            <span className="font-mono text-micro tracking-normal tabular-nums text-alabaster-300">
              {atRisk.length} de {data.assetsTotal}
            </span>
          </header>
          {atRisk.length > 0 ? (
            <ul className="mt-3 divide-y divide-void-700">
              {atRisk.map((asset) => (
                <li key={asset.id}>
                  <Link
                    href={`/assets/${asset.id}` as Route}
                    className="flex items-center justify-between gap-3 py-2.5 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
                  >
                    <span className="min-w-0 truncate font-mono text-body text-alabaster-100">
                      {asset.value}
                    </span>
                    <SeverityBadge severity={asset.maxSeverity === "crit" ? "crit" : "high"} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-body text-alabaster-400">Nenhum alvo com severidade crítica ou alta.</p>
          )}
        </section>

        <section
          aria-labelledby="coverage-title"
          className="frame p-4 sm:p-5"
        >
          <header className="flex items-center justify-between gap-4">
            <h2 id="coverage-title" className="text-h3 font-semibold text-alabaster-100">
              Cobertura
            </h2>
            <ArrowLink href="/assets">Ver alvos</ArrowLink>
          </header>
          <p className="mt-3 font-display text-h2 font-bold uppercase tabular-nums text-alabaster-100">
            <NumberTicker value={verifiedPercent} delay={SEGMENTS.length * STAGGER} />%
          </p>
          <p className="mt-2 text-body text-alabaster-400 tabular-nums">
            {data.verifiedCount} de {data.assetsTotal} {plural(data.assetsTotal, "alvo verificado", "alvos verificados")}
            {data.pendingCount > 0 ? ` · ${data.pendingCount} pendentes` : ""}
          </p>
          <div aria-hidden="true" className="mt-4 flex h-1.5 w-full overflow-hidden bg-void-850">
            <span className="bg-state-verified" style={{ flexGrow: data.verifiedCount, flexBasis: 0 }} />
            <span className="bg-state-running/60" style={{ flexGrow: data.pendingCount, flexBasis: 0 }} />
          </div>
        </section>
      </div>
    </div>
  );
}
