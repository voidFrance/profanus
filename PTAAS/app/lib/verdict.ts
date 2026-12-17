import type { FindingSeverity, RunState } from './queries/shared';

/**
 * Veredito de uma varredura: a leitura de uma linha que o cliente entende sem
 * abrir o laudo. Derivado, nunca gravado — a fonte de verdade sao os achados
 * (findings) e a cobertura (coverage), nao os contadores do motor.
 */
export type Verdict = 'exposed' | 'attention' | 'clean' | 'inconclusive';

/** Contadores por severidade, com chaves explicitas (noUncheckedIndexedAccess). */
export interface SeverityCounts {
  crit: number;
  high: number;
  med: number;
  low: number;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  exposed: 'EXPOSTO',
  attention: 'ATENÇÃO',
  clean: 'LIMPO',
  inconclusive: 'INCONCLUSO',
};

/** Cor do veredito no console (tokens de globals.css). */
export const VERDICT_TONE: Record<Verdict, string> = {
  exposed: 'text-sev-critical',
  attention: 'text-sev-medium',
  clean: 'text-ok',
  inconclusive: 'text-alabaster-400',
};

export function emptySeverityCounts(): SeverityCounts {
  return { crit: 0, high: 0, med: 0, low: 0 };
}

/** Soma um achado no balde da severidade. */
export function addSeverityCount(sev: SeverityCounts, key: FindingSeverity, count = 1): void {
  sev[key] = (sev[key] ?? 0) + count;
}

/**
 * Regra unica do veredito.
 *
 * - `inconclusive`: a varredura nao fechou, ou fechou com etapa que nao testou
 *   nada e mesmo assim pulou trabalho (cobertura parcial). Contagem sem
 *   cobertura mente: zero achado em metade do escopo nao e "limpo".
 * - `exposed`: ha achado critico ou alto.
 * - `attention`: so medio/baixo.
 * - `clean`: fechou, sem falha de cobertura e sem achado.
 */
export function verdictOf(input: {
  state: RunState;
  sev: SeverityCounts;
  coverageGaps: number;
}): Verdict {
  if (input.state !== 'done') return 'inconclusive';
  if (input.coverageGaps > 0) return 'inconclusive';
  if (input.sev.crit > 0 || input.sev.high > 0) return 'exposed';
  if (input.sev.med > 0 || input.sev.low > 0) return 'attention';
  return 'clean';
}
