import type { CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";
import { formatDuration } from "@/lib/queries/format";
import { SEVERITY_ORDER } from "@/lib/queries/shared";
import { VERDICT_LABEL, VERDICT_TONE } from "@/lib/verdict";
import type { ShowcaseRun } from "@/lib/showcase-runs";

/**
 * A prova que o visitante ve antes de falar com a gente: as ultimas varreduras
 * que sairam do motor, com o veredito calculado de achados e cobertura.
 * Sem dado real a seccao nao existe — melhor ausente que falsa.
 */

const SEV_LABEL: Record<string, { one: string; many: string; tone: string }> = {
  crit: { one: "crítico", many: "críticos", tone: "text-sev-critical" },
  high: { one: "alto", many: "altos", tone: "text-sev-high" },
  med: { one: "médio", many: "médios", tone: "text-sev-medium" },
  low: { one: "baixo", many: "baixos", tone: "text-sev-low" },
};

function RunFindings({ run }: { run: ShowcaseRun }) {
  const present = SEVERITY_ORDER.filter((severity) => run.sev[severity] > 0);
  if (present.length === 0) {
    return <span className="font-mono text-micro text-alabaster-400">—</span>;
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-micro">
      {present.map((severity) => (
        <span key={severity} className={SEV_LABEL[severity]?.tone ?? "text-alabaster-300"}>
          {run.sev[severity]} {run.sev[severity] === 1 ? SEV_LABEL[severity]?.one : SEV_LABEL[severity]?.many}
        </span>
      ))}
    </span>
  );
}

export function LatestRuns({ runs }: { runs: readonly ShowcaseRun[] }) {
  if (runs.length === 0) return null;

  return (
    <SectionShell id="varreduras" titleId="varreduras-title" className="border-t border-void-700">
      <p className="font-mono text-micro font-medium uppercase text-alabaster-300">
        O que sai do motor
      </p>
      <h2
        id="varreduras-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        Últimas varreduras
      </h2>
      <p className="mt-2 max-w-[62ch] text-pretty text-body text-alabaster-300">
        Cada linha é uma execução real. O veredito vem dos achados confirmados e da cobertura do
        escopo: execução que não fechou, ou que pulou trabalho, aparece como inconclusa — nunca
        como limpa.
      </p>

      <div className="mt-6 hidden overflow-x-auto border border-line-ui md:block">
        <table className="w-full min-w-[620px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line-ui bg-void-900">
              <th scope="col" className="px-4 py-3 font-mono text-micro font-medium uppercase text-alabaster-300">Alvo</th>
              <th scope="col" className="px-4 py-3 font-mono text-micro font-medium uppercase text-alabaster-300">Veredito</th>
              <th scope="col" className="px-4 py-3 font-mono text-micro font-medium uppercase text-alabaster-300">Achados</th>
              <th scope="col" className="px-4 py-3 text-right font-mono text-micro font-medium uppercase text-alabaster-300">Duração</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((run) => (
              <tr key={run.id} className="border-b border-line-ui/60 last:border-b-0">
                <td className="px-4 py-3 font-mono text-body text-alabaster-100">{run.target}</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-micro uppercase tracking-[0.12em] ${VERDICT_TONE[run.verdict]}`}>
                    <span aria-hidden className="size-1.5 rounded-full bg-current" />
                    {VERDICT_LABEL[run.verdict]}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <RunFindings run={run} />
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-micro tabular-nums text-alabaster-300">
                  {formatDuration(run.startedAt, run.finishedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-6 grid gap-3 md:hidden">
        {runs.map((run) => (
          <li key={run.id} className="border border-line-ui bg-void-950 p-4">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words font-mono text-body text-alabaster-100">{run.target}</span>
              <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-micro uppercase tracking-[0.12em] ${VERDICT_TONE[run.verdict]}`}>
                <span aria-hidden className="size-1.5 rounded-full bg-current" />
                {VERDICT_LABEL[run.verdict]}
              </span>
            </div>
            <div className="mt-3 flex items-end justify-between gap-3 border-t border-void-700 pt-3">
              <RunFindings run={run} />
              <span className="shrink-0 font-mono text-micro tabular-nums text-alabaster-300">
                <span className="sr-only">Duração: </span>
                {formatDuration(run.startedAt, run.finishedAt)}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </SectionShell>
  );
}
