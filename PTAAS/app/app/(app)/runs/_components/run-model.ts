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
  e3e: "Subagentes IA",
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
  const lower = name.trim().toLowerCase();
  if (lower in PHASE_LABEL) {
    return { label: PHASE_LABEL[lower]!, code: lower.toUpperCase() };
  }
  const byOrd = ["e0", "e1", "e2", "e3", "e3e", "e4", "e5"];
  const key = ordinal !== null && ordinal >= 0 && ordinal < byOrd.length ? byOrd[ordinal]! : null;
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

/** Contadores do motor em português; `seconds` e chaves técnicas redundantes saem. */
const COUNTER_LABEL: Record<string, [string, string]> = {
  observations: ["observação", "observações"],
  observations_total: ["observação", "observações"],
  coverage: ["coberto", "cobertos"],
  coverage_tested_total: ["teste executado", "testes executados"],
  coverage_skipped_total: ["ignorado", "ignorados"],
  candidates: ["candidato", "candidatos"],
  candidates_total: ["candidato", "candidatos"],
  errors: ["erro", "erros"],
  errors_total: ["erro", "erros"],
  findings: ["achado", "achados"],
  findings_total: ["achado", "achados"],
  degraded: ["degradado", "degradados"],
  skipped: ["ignorado", "ignorados"],
  suppressed_total: ["suprimido", "suprimidos"],
  seconds_total: ["s totais", "s totais"],
};

const HIDDEN_COUNTERS = new Set([
  "seconds",
  "engine_exit_code",
  "callback_failed",
  "e0.done",
  "e1.done",
  "e2.done",
  "e3.done",
  "e3e.done",
  "e4.done",
  "e5.done",
]);

export function humanCounters(phase: RunPhaseItem): { text: string; alert: boolean }[] {
  return counterPairs(phase).flatMap(({ key, value }) => {
    if (HIDDEN_COUNTERS.has(key) || value === 0) return [];
    const label = COUNTER_LABEL[key];
    const formatted = key === "seconds_total" ? value.toFixed(1) : String(value);
    const text = label ? `${formatted} ${value === 1 ? label[0] : label[1]}` : `${formatted} ${key}`;
    return [{ text, alert: key === "errors" || key === "errors_total" }];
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

const PIPELINE_ORDER = ["e0", "e1", "e2", "e3", "e3e", "e4", "e5"] as const;

/** Expande as fases persistidas para o pipeline completo real (mostra as futuras como pendentes). */
export function fullPipelinePhases(phases: RunPhaseItem[]): RunPhaseItem[] {
  const byName = new Map<string, RunPhaseItem>();
  for (const phase of phases) {
    byName.set(phase.name.trim().toLowerCase(), phase);
  }
  const ordered: RunPhaseItem[] = PIPELINE_ORDER.map((stage, ordinal) => {
    const existing = byName.get(stage);
    if (existing) {
      byName.delete(stage);
      return { ...existing, ordinal };
    }
    return {
      id: `pending:${stage}`,
      name: stage,
      ordinal,
      state: "pending",
      startedAt: null,
      finishedAt: null,
      counters: {},
    };
  });
  for (const extra of byName.values()) {
    ordered.push(extra);
  }
  return ordered;
}

export interface PhaseWindow {
  start: Date | null;
  end: Date | null;
  ms: number | null;
}

/**
 * Coloca as fases em sequência a partir do início da varredura.
 * O callback grava o fim de todas juntas e recua o início pela duração
 * de cada uma, então o relógio gravado não segue a ordem do motor.
 */
export function phaseWindows(
  phases: RunPhaseItem[],
  runStartedAt: Date | string | null | undefined,
  now: number,
): Map<string, PhaseWindow> {
  const ordered = [...phases].sort((a, b) => a.ordinal - b.ordinal || a.name.localeCompare(b.name));
  let cursor = toDate(runStartedAt)?.getTime() ?? null;
  const out = new Map<string, PhaseWindow>();

  for (const phase of ordered) {
    if (cursor === null || phase.state === "pending") {
      const start = toDate(phase.startedAt);
      const end = toDate(phase.finishedAt);
      out.set(phase.id, { start, end, ms: phaseDurationMs(phase, now) });
      if (end) cursor = end.getTime();
      continue;
    }
    const measured = phase.state === "running" ? null : phaseDurationMs(phase, now);
    const ms = phase.state === "running" ? Math.max(0, now - cursor) : Math.max(0, measured ?? 0);
    const start = new Date(cursor);
    const end = new Date(cursor + ms);
    out.set(phase.id, { start, end, ms });
    cursor += ms;
  }
  return out;
}

export function phaseFaultCount(phase: RunPhaseItem): number {
  return phaseCounter(phase, "errors") ?? 0;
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
export function buildTelemetry(
  phases: RunPhaseItem[],
  now: number,
  runStartedAt?: Date | string | null,
): TelemetryLine[] {
  const windows = phaseWindows(phases, runStartedAt, now);
  const events: Array<{ at: number; ordinal: number; line: TelemetryLine }> = [];

  for (const phase of phases) {
    const { label } = readablePhase(phase.name, phase.ordinal);
    const window = windows.get(phase.id);
    const start = window?.start ?? toDate(phase.startedAt);
    const finish = window?.end ?? toDate(phase.finishedAt);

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
      const duration = formatMs(window?.ms ?? phaseDurationMs(phase, now));
      const failed = phase.state === "error";
      const faults = phaseFaultCount(phase) > 0;
      const pairs = humanCounters(phase).map((c) => c.text);
      const base = failed
        ? `${label} falhou após ${duration}`
        : faults
          ? `${label} concluída com falhas em ${duration}`
          : `${label} concluída em ${duration}`;
      events.push({
        at: finish.getTime(),
        ordinal: phase.ordinal,
        line: {
          id: `${phase.id}:finish`,
          time: clockUtcMs(finish),
          level: failed || faults ? "ERR" : "OK",
          message: pairs.length > 0 ? `${base}: ${pairs.join(", ")}` : base,
        },
      });
    }
  }

  events.sort((a, b) => a.at - b.at || a.ordinal - b.ordinal);
  return events.map((event) => event.line);
}
