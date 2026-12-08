import type { CSSProperties } from "react";
import type { RunPhaseItem } from "@/lib/queries/runs";
import { StatusGlyph, type StatusKind } from "@/components/ui/status-mark";
import {
  clockUtc,
  formatMs,
  humanCounters,
  phaseDurationMs,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";
import { ScanMeter } from "@/components/hud/readout";
import { toDate } from "@/lib/queries/format";

const KIND: Record<RunPhaseItem["state"], StatusKind> = {
  pending: "queued",
  running: "running",
  done: "done",
  error: "error",
};

const STATE_LABEL: Record<RunPhaseItem["state"], string> = {
  pending: "Pendente",
  running: "Em curso",
  done: "Concluída",
  error: "Falhou",
};

/**
 * Fases como trilho vertical: cada fase é um nó com o seu glifo de estado;
 * a linha entre nós enche-se de brasa à medida que as fases terminam.
 * Sem códigos internos (E0…E5) e sem pílulas: o estado é o glifo + palavra.
 */
export function PhaseTimeline({
  phases,
  now,
  stalled = false,
}: {
  phases: RunPhaseItem[];
  now: number;
  /** Run sem resposta: a fase "em curso" para de girar e diz que não há sinal. */
  stalled?: boolean;
}) {
  const rows = phases.map((phase) => ({
    phase,
    name: readablePhase(phase.name, phase.ordinal).label,
    ms: phaseDurationMs(phase, now),
  }));
  const longest = Math.max(0, ...rows.map((row) => row.ms ?? 0));

  return (
    <ol
      aria-label="Fases da varredura"
      className="phase-rail frame px-4 pt-5 sm:px-5"
    >
      {rows.map(({ phase, name, ms }, index) => {
        const start = toDate(phase.startedAt);
        const counters = humanCounters(phase);
        const ratio = ms !== null && longest > 0 ? ms / longest : 0;
        const next = rows[index + 1]?.phase.state;
        const segment =
          phase.state === "done" ? (next === "pending" ? "partial" : "full") : "none";
        const isRunning = phase.state === "running";
        return (
          <li
            key={phase.id}
            className="phase-row grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[28px_minmax(0,1fr)_96px_minmax(120px,200px)]"
            data-state={phase.state}
          >
            {/* nó + segmento do trilho */}
            <span aria-hidden="true" className="relative flex justify-center pt-[3px]">
              <span className="phase-node relative z-10 flex size-[18px] items-center justify-center bg-void-900">
                <StatusGlyph kind={isRunning && stalled ? "stalled" : KIND[phase.state]} />
              </span>
              {index < rows.length - 1 ? (
                <span className="absolute bottom-[-6px] top-[26px] w-[2px] bg-void-700">
                  <span
                    className="phase-fill absolute inset-0 origin-top bg-ember"
                    style={{ transform: `scaleY(${segment === "full" ? 1 : segment === "partial" ? 0.5 : 0})` } as CSSProperties}
                  />
                </span>
              ) : null}
            </span>

            {/* nome, estado e contadores */}
            <div className="min-w-0 pb-6">
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className={`text-body font-medium ${phase.state === "pending" ? "text-alabaster-400" : "text-alabaster-100"}`}>
                  {name}
                </span>
                <span key={phase.state} className={`fx-print text-body ${isRunning ? "text-state-running" : "text-alabaster-400"}`}>
                  {isRunning && stalled ? "Sem resposta" : STATE_LABEL[phase.state]}
                </span>
              </p>
              {counters.length > 0 ? (
                <p className="mt-1 text-micro tabular-nums text-alabaster-400">
                  {counters.map((c, i) => (
                    <span key={c.text} className={c.alert ? "text-sev-critical" : undefined}>
                      {i > 0 ? ", " : ""}
                      {c.text}
                    </span>
                  ))}
                </p>
              ) : null}
            </div>

            {/* início */}
            <p className="hidden pt-[1px] font-mono text-micro tabular-nums text-alabaster-400 sm:block">
              {start ? clockUtc(start) : ""}
            </p>

            {/* duração + barra relativa */}
            <div className="col-start-2 -mt-4 mb-6 flex items-center gap-3 sm:col-start-auto sm:mt-0 sm:mb-0 sm:self-start sm:pt-[3px]">
              {isRunning && !stalled ? (
                <span className="flex-1">
                  <ScanMeter value={ratio} label={isRunning && phase.step ? `${name} · ${phase.step}` : `${name} em curso`} cells={12} />
                </span>
              ) : (
                <span aria-hidden="true" className="relative h-1 flex-1 overflow-hidden bg-void-800">
                  {ratio > 0 ? (
                    <span
                      className="absolute inset-0 origin-left bg-alabaster-400/50"
                      style={{ transform: `scaleX(${ratio})` } as CSSProperties}
                    />
                  ) : null}
                </span>
              )}
              <span className="min-w-14 whitespace-nowrap text-right font-mono text-micro tabular-nums text-alabaster-300">
                {ms !== null && ms > 0 ? formatMs(ms) : ""}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
