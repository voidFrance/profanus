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

const STATE_COLOR: Record<RunPhaseItem["state"], string> = {
  pending: "text-alabaster-400",
  running: "text-state-running",
  done: "text-state-verified",
  error: "text-state-error",
};

/**
 * Fases como trilho vertical: cada fase é um nó com o seu glifo de estado;
 * a linha entre nós enche-se de brasa à medida que as fases terminam.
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

  return (
    <ol
      aria-label="Fases da varredura"
      className="phase-rail frame px-4 py-4 sm:px-5"
    >
      {rows.map(({ phase, name, ms }, index) => {
        const start = toDate(phase.startedAt);
        const counters = humanCounters(phase);
        const next = rows[index + 1]?.phase.state;
        const segment =
          phase.state === "done" ? (next === "pending" ? "partial" : "full") : "none";
        const isRunning = phase.state === "running";
        const isLast = index === rows.length - 1;
        const detail =
          phase.stepDetail && phase.stepDetail.trim().toLowerCase() !== (phase.step ?? "").trim().toLowerCase()
            ? phase.stepDetail.trim()
            : null;

        return (
          <li
            key={phase.id}
            className="phase-row grid grid-cols-[24px_minmax(0,1fr)_auto] items-start gap-x-3"
            data-state={phase.state}
          >
            {/* nó + segmento do trilho */}
            <span aria-hidden="true" className="relative flex self-stretch justify-center pt-[3px]">
              <span className="phase-node relative z-10 flex size-[18px] items-center justify-center bg-void-900">
                <StatusGlyph kind={isRunning && stalled ? "stalled" : KIND[phase.state]} />
              </span>
              {!isLast ? (
                <span className="absolute bottom-0 top-[24px] w-px bg-void-700">
                  <span
                    className={`phase-fill absolute inset-0 origin-top ${
                      next === "running" ? "bg-state-running/55" : "bg-state-verified/45"
                    }`}
                    style={{ transform: `scaleY(${segment === "full" ? 1 : segment === "partial" ? 0.5 : 0})` } as CSSProperties}
                  />
                </span>
              ) : null}
            </span>

            {/* nome, estado, atividade ao vivo ou contadores */}
            <div className={`min-w-0 ${isLast ? "pb-1" : "pb-5"}`}>
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span
                  className={`text-body font-medium ${phase.state === "pending" ? "text-alabaster-400" : "text-alabaster-100"}`}
                >
                  {name}
                </span>
                <span
                  key={phase.state}
                  className={`fx-print font-mono text-micro ${isRunning && stalled ? "text-state-error" : STATE_COLOR[phase.state]}`}
                >
                  {isRunning && stalled ? "Sem resposta" : STATE_LABEL[phase.state]}
                </span>
              </p>

              {isRunning && !stalled ? (
                <div className="mt-2 space-y-1.5">
                  <div className="flex min-w-0 items-center gap-2">
                    {phase.step ? (
                      <span className="shrink-0 border border-void-700 bg-void-850 px-1.5 py-0.5 font-mono text-micro text-ember-text">
                        {phase.step}
                      </span>
                    ) : null}
                    <span className="min-w-0 truncate font-mono text-micro text-alabaster-300">
                      {detail ?? (phase.step ? "em execução…" : "iniciando etapa…")}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="relative h-[2px] w-full overflow-hidden bg-void-800"
                  >
                    <span className="block h-full w-full animate-pulse bg-gradient-to-r from-ember/15 via-ember to-ember/15 motion-reduce:animate-none" />
                  </div>
                </div>
              ) : null}

              {!isRunning && counters.length > 0 ? (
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

            {/* horário de início + duração em coluna dedicada */}
            <div className="flex shrink-0 items-center gap-3 pt-[2px]">
              {start ? (
                <span className="hidden font-mono text-micro tabular-nums text-alabaster-400 sm:inline">
                  {clockUtc(start)}
                </span>
              ) : null}
              <span
                className={`min-w-12 whitespace-nowrap text-right font-mono text-micro tabular-nums ${
                  isRunning && !stalled
                    ? "text-state-running"
                    : phase.state === "pending"
                      ? "text-alabaster-400/60"
                      : "text-alabaster-300"
                }`}
              >
                {formatMs(ms)}
              </span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
