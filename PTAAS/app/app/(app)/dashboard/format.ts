const pad = (n: number): string => String(n).padStart(2, '0');

/** Data UTC estável (sem Intl) para o servidor e o cliente lerem o mesmo texto. */
export function formatDateTime(date: Date): string {
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

export function formatDuration(start: Date, end: Date | null): string {
  if (!end) return 'em curso';
  const total = Math.max(0, Math.round((end.getTime() - start.getTime()) / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) return `${hours}h ${pad(minutes)}m`;
  if (minutes > 0) return `${minutes}m ${pad(seconds)}s`;
  return `${seconds}s`;
}

export function elapsedSince(start: Date, now: Date = new Date()): string {
  const total = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
  if (total < 60) return `há ${total}s`;
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours}h ${minutes % 60}m`;
  const days = Math.floor(hours / 24);
  return `há ${days}d ${hours % 24}h`;
}

/** Contador de fase: o motor grava `<fase>.<chave>` (ex.: `e1.coverage`). */
export function phaseCounter(
  counters: Record<string, number>,
  phase: string,
  key: string,
): number | undefined {
  const value = counters[`${phase.toLowerCase()}.${key}`];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
