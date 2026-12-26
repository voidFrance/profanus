import type { CSSProperties } from "react";
import type { RunPhaseItem } from "@/lib/queries/runs";
import { StatusGlyph, type StatusKind } from "@/components/ui/status-mark";
import {
  clockUtc,
  formatMs,
  humanCounters,
  phaseFaultCount,
  phaseWindows,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";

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
  runStartedAt,
  stalled = false,
  runFinished = false,
}: {
  phases: RunPhaseItem[];
  now: number;
  runStartedAt: Date | string | null;
  /** Run sem resposta: a fase "em curso" para de girar e diz que não há sinal. */
  stalled?: boolean;
  /** Run já encerrado: fases ainda em `pending` foram puladas (ex.: prazo/orçamento). */
  runFinished?: boolean;
}) {
  const windows = phaseWindows(phases, runStartedAt, now);
  const rows = phases.map((phase) => {
    const window = windows.get(phase.id);
    return {
      phase,
      name: readablePhase(phase.name, phase.ordinal).label,
      ms: window?.ms ?? null,
      start: window?.start ?? null,
      end: window?.end ?? null,
      faults: phaseFaultCount(phase),
    };
  });
  const total = rows.reduce((sum, row) => sum + (row.ms ?? 0), 0);
  let cursor = 0;

  return (
    <ol
      aria-label="Fases da varredura"
      className="phase-rail frame px-4 pt-5 sm:px-5"
    >
      {rows.map(({ phase, name, ms, start, end, faults }, index) => {
        const counters = humanCounters(phase);
        const share = ms !== null && total > 0 ? ms / total : 0;
        const offset = total > 0 ? cursor / total : 0;
        cursor += ms ?? 0;
        const withFaults = phase.state === "done" && faults > 0;
        const glyph = withFaults ? "error" : KIND[phase.state];
        const next = rows[index + 1]?.phase.state;
        const segment =
          phase.state === "done" ? (next === "pending" ? "partial" : "full") : "none";
        const isRunning = phase.state === "running";
        return (
          <li
            key={phase.id}
            className="phase-row grid grid-cols-[28px_minmax(0,1fr)] gap-x-3 sm:grid-cols-[28px_minmax(0,1fr)_9.5rem_minmax(136px,196px)]"
            data-state={phase.state}
          >
            {/* nó + segmento do trilho */}
            <span aria-hidden="true" className="relative flex justify-center pt-[3px]">
              <span className="phase-node relative z-10 flex size-[18px] items-center justify-center bg-void-900">
                <StatusGlyph kind={isRunning && stalled ? "stalled" : glyph} />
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
                <span key={phase.state} className={`fx-print text-body ${isRunning ? "text-state-running" : withFaults ? "text-state-error" : "text-alabaster-400"}`}>
                  {isRunning && stalled
                    ? "Sem resposta"
                    : withFaults
                      ? "Concluída com falhas"
                      : phase.state === "pending" && runFinished
                        ? "Pulada"
                        : STATE_LABEL[phase.state]}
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
            <p className="hidden whitespace-nowrap pt-[1px] font-mono text-micro tabular-nums text-alabaster-300 sm:block">
              {start ? clockUtc(start) : ""}
              {end && start ? <span className="text-alabaster-400"> – {clockUtc(end)}</span> : null}
            </p>

            {/* duração + barra relativa (sem texto redundante colidindo com o relógio) */}
            <div className="col-start-2 -mt-4 mb-6 flex min-w-0 items-center gap-3 sm:col-start-auto sm:mt-0 sm:mb-0 sm:self-start sm:pt-[5px]">
              {isRunning && !stalled ? (
                <span
                  role="progressbar"
                  aria-label={`${name} em curso`}
                  className="relative h-1.5 min-w-12 flex-1 overflow-hidden bg-void-800"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-2/5 animate-pulse bg-state-running motion-reduce:animate-none"
                  />
                </span>
              ) : (
                <span aria-hidden="true" className="relative h-1.5 min-w-12 flex-1 overflow-hidden bg-void-800">
                  {share > 0 ? (
                    <span
                      className={`absolute inset-y-0 ${withFaults ? "bg-state-error" : "bg-alabaster-200"}`}
                      style={{ left: `${offset * 100}%`, width: `${Math.max(share * 100, 1.5)}%` } as CSSProperties}
                    />
                  ) : null}
                </span>
              )}
              <span className="w-16 shrink-0 whitespace-nowrap text-right font-mono text-micro tabular-nums text-alabaster-300">
                {ms !== null && ms > 0 ? formatMs(ms) : "—"}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
