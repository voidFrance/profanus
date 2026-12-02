import type { BadgeSeverity } from '@/components/ui/badge';

/**
 * Tipos e normalizações partilhados pelas leituras de runs/achados.
 * A BD guarda severidades do motor (`critical`, `medium`); o console usa
 * os tokens do design system (`crit`, `med`). A conversão faz-se na borda.
 */

export const SEVERITY_ORDER = ['crit', 'high', 'med', 'low'] as const;
export type FindingSeverity = (typeof SEVERITY_ORDER)[number];

export const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  crit: 'CRÍTICA',
  high: 'ALTA',
  med: 'MÉDIA',
  low: 'BAIXA',
};

const SEVERITY_ALIASES: Record<FindingSeverity, readonly string[]> = {
  crit: ['critical', 'crit'],
  high: ['high'],
  med: ['medium', 'med'],
  low: ['low', 'info'],
};

export function severityAliases(severity: FindingSeverity): string[] {
  return [...SEVERITY_ALIASES[severity]];
}

export function normalizeSeverity(raw: string | null | undefined): FindingSeverity {
  const value = raw?.trim().toLowerCase();
  if (value === 'critical' || value === 'crit') return 'crit';
  if (value === 'high') return 'high';
  if (value === 'medium' || value === 'med') return 'med';
  return 'low';
}

export const RUN_STATES = ['pending', 'running', 'done', 'error'] as const;
export type RunState = (typeof RUN_STATES)[number];

export const RUN_STATUS_META: Record<
  RunState,
  { severity: BadgeSeverity; label: string }
> = {
  done: { severity: 'ok', label: 'CONCLUÍDO' },
  running: { severity: 'warn', label: 'EM CURSO' },
  pending: { severity: 'low', label: 'AGENDADA' },
  error: { severity: 'crit', label: 'ERRO' },
};

export function normalizeRunState(raw: string | null | undefined): RunState {
  const value = raw?.trim().toLowerCase();
  if (value === 'running') return 'running';
  if (value === 'done') return 'done';
  if (value === 'error') return 'error';
  return 'pending';
}

export interface SeverityCounts {
  crit: number;
  high: number;
  med: number;
  low: number;
  total: number;
}

export function emptySeverityCounts(): SeverityCounts {
  return { crit: 0, high: 0, med: 0, low: 0, total: 0 };
}

export function severityFromRank(rank: number): FindingSeverity {
  if (rank === 0) return 'crit';
  if (rank === 1) return 'high';
  if (rank === 2) return 'med';
  return 'low';
}

export const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID_RE.test(value));
}
