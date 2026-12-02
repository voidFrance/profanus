/** Formatação de datas/duração do console. Tudo em UTC, sem locale implícito. */

const MONTHS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
] as const;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function toDate(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** `2026-11-28 22:37:42 UTC` — o mesmo formato das tabelas do console. */
export function formatUtc(value: Date | string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`
  );
}

/** `2026-11-28` para títulos de relatório. */
export function formatDateUtc(value: Date | string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/** Duração entre dois instantes; `agora` só entra quando o run ainda não fechou. */
export function formatDuration(
  start: Date | string | null | undefined,
  end: Date | string | null | undefined,
): string {
  const from = toDate(start);
  if (!from) return '—';
  const to = toDate(end) ?? new Date();
  const ms = Math.max(0, to.getTime() - from.getTime());
  if (ms < 1000) return `${ms}ms`;
  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(2).replace('.', ',')}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = Math.round(totalSeconds % 60);
  if (minutes < 60) return `${pad(minutes)}m ${pad(seconds)}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${pad(minutes % 60)}m`;
}

/** Identificador curto para tabelas; o UUID completo fica no `title`/link. */
export function shortId(id: string, length = 8): string {
  return id.slice(0, length);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kib = bytes / 1024;
  if (kib < 1024) return `${kib.toFixed(1).replace('.', ',')} KiB`;
  return `${(kib / 1024).toFixed(2).replace('.', ',')} MiB`;
}

/** Data legível por humanos para metadados do achado. */
export function formatDetected(value: Date | string | null | undefined): string {
  const date = toDate(value);
  if (!date) return '—';
  return `${pad(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

/** Idade curta para filas: `há 3 min`, `há 5 h`, `há 2 d`. */
export function formatAge(value: Date | string | null | undefined, now: number = Date.now()): string {
  const date = toDate(value);
  if (!date) return '—';
  const minutes = Math.max(0, Math.floor((now - date.getTime()) / 60_000));
  if (minutes < 1) return 'agora';
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  return `há ${Math.floor(hours / 24)} d`;
}
