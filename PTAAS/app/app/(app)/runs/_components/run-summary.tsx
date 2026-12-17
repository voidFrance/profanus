import { SeverityBadge } from "@/app/(app)/_components/status";
import { SEVERITY_ORDER } from "@/lib/queries/shared";
import { VERDICT_LABEL, VERDICT_TONE, type SeverityCounts, type Verdict } from "@/lib/verdict";

/**
 * Celulas-resumo da lista de varreduras: achados por severidade, veredito e
 * perfil de acesso. Usam o vocabulario do console (glifo + palavra), nao
 * pilula colorida: a cor ja carrega a severidade no glifo.
 */

/** So as severidades com achado; zero nao ocupa espaco. */
export function SeverityCells({ sev }: { sev: SeverityCounts }) {
  const present = SEVERITY_ORDER.filter((severity) => sev[severity] > 0);

  if (present.length === 0) {
    return <span className="text-micro text-alabaster-400">—</span>;
  }

  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {present.map((severity) => (
        <span key={severity} className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <SeverityBadge severity={severity} />
          <span className="font-mono text-micro tabular-nums text-alabaster-200">{sev[severity]}</span>
        </span>
      ))}
    </span>
  );
}

export function VerdictMark({ verdict }: { verdict: Verdict }) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 whitespace-nowrap font-mono text-micro uppercase tracking-[0.12em]",
        VERDICT_TONE[verdict],
      ].join(" ")}
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
      {VERDICT_LABEL[verdict]}
    </span>
  );
}

const MODE_LABEL: Record<string, string> = {
  // runs.mode no Profanus: live = varredura real (so o que o alvo expoe), fixture = dado simulado.
  // black/grey/white ficam prontos para quando o perfil de acesso virar coluna propria.
  live: "CAIXA PRETA",
  fixture: "SIMULADO",
  black: "CAIXA PRETA",
  "black-box": "CAIXA PRETA",
  blackbox: "CAIXA PRETA",
  grey: "CAIXA CINZA",
  gray: "CAIXA CINZA",
  "grey-box": "CAIXA CINZA",
  white: "CAIXA BRANCA",
  "white-box": "CAIXA BRANCA",
  whitebox: "CAIXA BRANCA",
};

export function modeLabel(mode: string | null): string {
  if (!mode) return "—";
  const key = mode.trim().toLowerCase();
  return MODE_LABEL[key] ?? mode.trim().toUpperCase();
}

export function ModeMark({ mode }: { mode: string | null }) {
  return (
    <span className="whitespace-nowrap font-mono text-micro uppercase tracking-[0.08em] text-alabaster-300">
      {modeLabel(mode)}
    </span>
  );
}
