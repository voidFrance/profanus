import { formatDuration, toDate } from "@/lib/queries/format";
import type { RunPhaseItem } from "@/lib/queries/runs";

/**
 * Derivações puras sobre os dados reais do run (fases, contadores, instantes).
 * Não cria fases, métricas nem eventos que não existam na BD.
 */

const PHASE_LABEL: Record<string, string> = {
  e0: "Coleta",
  e1: "Superfície",
  e2: "Dependências",
  e3: "Classes",
  e4: "Confirmação",
  e5: "Relatório",
};

export const PHASE_STATE_LABEL = {
  pending: "pendente",
  running: "em curso",
  done: "concluída",
  error: "com erro",
} as const;

export interface PhaseIdentity {
  label: string;
  code: string | null;
}

/** Nome legível a partir do nome/ordinal reais do motor; sem rótulo quando não há mapeamento. */
export function readablePhase(name: string, ordinal: number | null): PhaseIdentity {
  const match = /^e([0-5])$/i.exec(name.trim());
  const key = match
    ? `e${match[1]}`
    : ordinal !== null && ordinal >= 0 && ordinal <= 5
      ? `e${ordinal}`
      : null;

  if (!key) return { label: name, code: null };
  return { label: PHASE_LABEL[key] ?? name, code: key.toUpperCase() };
}

export function phaseCounter(phase: RunPhaseItem, key: string): number | undefined {
  const value = phase.counters[`${phase.name.toLowerCase()}.${key}`];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export interface CounterPair {
  key: string;
  value: number;
}

/** Contadores reais da fase, com o prefixo da fase removido da chave. */
export function counterPairs(phase: RunPhaseItem): CounterPair[] {
  const prefix = `${phase.name.toLowerCase()}.`;
  return Object.entries(phase.counters).flatMap(([key, value]) =>
    typeof value === "number" && Number.isFinite(value)
      ? [{ key: key.startsWith(prefix) ? key.slice(prefix.length) : key, value }]
      : [],
  );
}

/** Contadores do motor em português; `seconds` e zeros saem (a duração já diz o tempo). */
const COUNTER_LABEL: Record<string, [string, string]> = {
  observations: ["observação", "observações"],
  coverage: ["coberto", "cobertos"],
  candidates: ["candidato", "candidatos"],
  errors: ["erro", "erros"],
  findings: ["achado", "achados"],
};

export function humanCounters(phase: RunPhaseItem): { text: string; alert: boolean }[] {
  return counterPairs(phase).flatMap(({ key, value }) => {
    if (key === "seconds" || value === 0) return [];
    const label = COUNTER_LABEL[key];
    const text = label ? `${value} ${value === 1 ? label[0] : label[1]}` : `${value} ${key}`;
    return [{ text, alert: key === "errors" }];
  });
}

/** Duração em ms: instantes reais; em curso conta até `now`; senão o contador `seconds`. */
export function phaseDurationMs(phase: RunPhaseItem, now: number): number | null {
  const start = toDate(phase.startedAt)?.getTime();
  if (start !== undefined) {
    const end =
      toDate(phase.finishedAt)?.getTime() ?? (phase.state === "running" ? now : undefined);
    if (end !== undefined) return Math.max(0, end - start);
  }
  const seconds = phaseCounter(phase, "seconds");
  return seconds === undefined ? null : Math.round(seconds * 1000);
}

export function formatMs(ms: number | null): string {
  return ms === null ? "—" : formatDuration(new Date(0), new Date(ms));
}

const pad = (value: number, width = 2): string => String(value).padStart(width, "0");

export function clockUtc(date: Date): string {
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

export function clockUtcMs(date: Date): string {
  return `${clockUtc(date)}.${pad(date.getUTCMilliseconds(), 3)}`;
}

export type TelemetryLevel = "INFO" | "OK" | "ERR";

export interface TelemetryLine {
  id: string;
  time: string;
  level: TelemetryLevel;
  message: string;
}

/** Uma linha por evento real de fase (início e fim), ordenadas por instante. */
export function buildTelemetry(phases: RunPhaseItem[], now: number): TelemetryLine[] {
  const events: Array<{ at: number; ordinal: number; line: TelemetryLine }> = [];

  for (const phase of phases) {
    const { label } = readablePhase(phase.name, phase.ordinal);
    const start = toDate(phase.startedAt);
    const finish = toDate(phase.finishedAt);

    if (start) {
      events.push({
        at: start.getTime(),
        ordinal: phase.ordinal,
        line: {
          id: `${phase.id}:start`,
          time: clockUtcMs(start),
          level: "INFO",
          message: `${label} iniciada`,
        },
      });
    }

    if (finish && (phase.state === "done" || phase.state === "error")) {
      const duration = formatMs(phaseDurationMs(phase, now));
      const failed = phase.state === "error";
      const pairs = humanCounters(phase).map((c) => c.text);
      const base = failed
        ? `${label} falhou após ${duration}`
        : `${label} concluída em ${duration}`;
      events.push({
        at: finish.getTime(),
        ordinal: phase.ordinal,
        line: {
          id: `${phase.id}:finish`,
          time: clockUtcMs(finish),
          level: failed ? "ERR" : "OK",
          message: pairs.length > 0 ? `${base}: ${pairs.join(", ")}` : base,
        },
      });
    }
  }

  events.sort((a, b) => a.at - b.at || a.ordinal - b.ordinal);
  return events.map((event) => event.line);
}
