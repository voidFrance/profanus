import Link from "next/link";
import type { Route } from "next";
import { ArrowLink } from "@/app/(app)/_components/actions";
import { RunsTable } from "@/app/(app)/runs/_components/runs-table";
import { verdictOf, type Verdict } from "@/lib/verdict";
import { SeverityBadge } from "@/app/(app)/_components/status";
import type { DashboardData } from "../data";
import type { SeverityCounts } from "@/lib/queries/shared";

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
  if (!data.lastRun && !data.openFindings) {
    return data.verifiedCount > 0
      ? "Posse confirmada. A equipe agendará a primeira varredura."
      : "Confirme a posse de um alvo para agendar a primeira varredura.";
  }
  if (data.openFindings === 0) {
    return data.pendingCount > 0
      ? `Nenhum achado aberto. ${data.pendingCount} ${plural(data.pendingCount, "alvo aguarda", "alvos aguardam")} prova de posse.`
      : "Nenhum achado aberto. Todos os alvos têm posse confirmada.";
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

  // O placar do veredito nas ultimas execucoes: e a frase que o cliente le primeiro.
  const tally: Record<Verdict, number> = { exposed: 0, attention: 0, clean: 0, inconclusive: 0 };
  for (const run of data.recentRuns) {
    tally[
      verdictOf({ state: run.state, sev: run.sev, coverageGaps: run.coverageGaps })
    ] += 1;
  }

  const atRisk = data.assets.filter(
    (asset) => asset.maxSeverity === "crit" || asset.maxSeverity === "high",
  );
  const criticalAssets = data.assets.filter((asset) => asset.maxSeverity === "crit").length;
  const verifiedPercent = percent(data.verifiedCount, data.assetsTotal);

  return (
    <div className="pf-dashboard space-y-5">
      <p className="text-balance border-l-2 border-ember pl-4 text-h2 font-semibold text-alabaster-100">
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

        <ul className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(100%,12rem),1fr))] gap-3">
          {SEGMENTS.map((seg) => (
            <li
              key={seg.key}
              className="flex items-center justify-between gap-3 border border-void-700 px-3 py-2.5"
            >
              <span className="flex items-center gap-2 text-body text-alabaster-100">
                <span aria-hidden="true" className={`size-2 ${seg.bar}`} />
                {seg.label}
              </span>
              <span className="font-mono text-body tabular-nums text-alabaster-100">
                {counts[seg.key]}
                <span className="text-alabaster-400"> · {percent(counts[seg.key], total)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </section>


      <section aria-labelledby="runs-title" className="frame p-4 sm:p-5">
        <header className="flex items-center justify-between gap-4">
          <h2 id="runs-title" className="text-h3 font-semibold text-alabaster-100">
            Últimas varreduras
          </h2>
          <span className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            <span className="font-mono text-micro tracking-normal tabular-nums text-alabaster-300">
              {tally.exposed > 0 ? `${tally.exposed} exposta${tally.exposed === 1 ? "" : "s"} · ` : ""}
              {tally.attention > 0 ? `${tally.attention} em atenção · ` : ""}
              {tally.clean > 0 ? `${tally.clean} limpa${tally.clean === 1 ? "" : "s"} · ` : ""}
              {tally.inconclusive > 0
                ? `${tally.inconclusive} inconclusa${tally.inconclusive === 1 ? "" : "s"} · `
                : ""}
              {data.recentRuns.length} {data.recentRuns.length === 1 ? "execução" : "execuções"}
            </span>
            <ArrowLink href="/runs">Ver todas</ArrowLink>
          </span>
        </header>
        <p className="mt-2 text-body text-alabaster-400">
          O veredito considera os achados confirmados e a cobertura do escopo.
        </p>
        <div className="mt-3">
          {data.recentRuns.length > 0 ? (
            <RunsTable runs={data.recentRuns} now={Date.now()} variant="compact" />
          ) : (
            <p className="text-body text-alabaster-400">Nenhuma varredura registrada ainda.</p>
          )}
        </div>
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
            <p className="mt-3 text-body text-alabaster-400">{data.lastRun ? "Nenhum alvo com severidade crítica ou alta." : "Aguardando a primeira varredura."}</p>
          )}
        </section>

        <section
          aria-labelledby="coverage-title"
          className="frame p-4 sm:p-5"
        >
          <header className="flex items-center justify-between gap-4">
            <h2 id="coverage-title" className="text-h3 font-semibold text-alabaster-100">
              Posse verificada
            </h2>
            <ArrowLink href="/assets">Ver alvos</ArrowLink>
          </header>
          <p className="mt-3 font-display text-h2 font-bold uppercase tabular-nums text-alabaster-100">
            {verifiedPercent}%
          </p>
          <p className="mt-2 text-body text-alabaster-400 tabular-nums">
            {data.verifiedCount} de {data.assetsTotal} {plural(data.assetsTotal, "alvo verificado", "alvos verificados")}
            {data.pendingCount > 0 ? ` · ${data.pendingCount} ${plural(data.pendingCount, "pendente", "pendentes")}` : ""}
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
