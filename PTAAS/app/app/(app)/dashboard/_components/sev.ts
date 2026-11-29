import type { Severity } from "../data";

export const SEVERITY_ORDER: readonly Severity[] = ["crit", "high", "med", "low"];

export const SEVERITY_LABEL: Record<Severity, string> = {
  crit: "Crítica",
  high: "Alta",
  med: "Média",
  low: "Baixa",
};

/** Barra de severidade: só cor de severidade, sem gradiente. */
export const SEVERITY_BAR: Record<Severity, string> = {
  crit: "bg-sev-critical",
  high: "bg-sev-high",
  med: "bg-sev-medium",
  low: "bg-sev-low",
};
