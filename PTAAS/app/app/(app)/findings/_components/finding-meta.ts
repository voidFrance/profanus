import type { FindingSeverity } from "@/lib/queries/shared";

/** Barra lateral de severidade (3px). Classes completas para o Tailwind as ver. */
export const SEVERITY_BAR: Record<FindingSeverity, string> = {
  crit: "bg-sev-critical",
  high: "bg-sev-high",
  med: "bg-sev-medium",
  low: "bg-sev-low",
};

/** Cor de texto da severidade, usada em valores de destaque. */
export const SEVERITY_TEXT: Record<FindingSeverity, string> = {
  crit: "text-sev-critical",
  high: "text-sev-high",
  med: "text-sev-medium",
  low: "text-sev-low",
};

const HTTP_METHOD_RE = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(.+)$/i;

/** Separa o método HTTP do caminho quando o endpoint o traz; caso contrário devolve só o caminho. */
export function parseEndpoint(endpoint: string): { method: string | null; path: string } {
  const trimmed = endpoint.trim();
  const match = HTTP_METHOD_RE.exec(trimmed);
  if (match) {
    return { method: (match[1] ?? "").toUpperCase(), path: (match[2] ?? "").trim() };
  }
  return { method: null, path: trimmed };
}

/** Rótulo de confiança tal como o console o mostra; `null` quando o dado não existe. */
export function confidenceLabel(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const key = value.toLowerCase();
  if (key === "proved") return "alta (provada)";
  if (key === "version") return "média (versão)";
  if (key === "info") return "informativa";
  return value;
}

/** Idade relativa curta em pt-BR, calculada no servidor para não divergir na hidratação. */
export function relativeAge(date: Date, now: number): string {
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `há ${months} ${months === 1 ? "mês" : "meses"}`;
  const years = Math.floor(days / 365);
  return `há ${years} ${years === 1 ? "ano" : "anos"}`;
}

/** Tempo em aberto por extenso (modo CEO), sem arredondar para zero. */
export function openDuration(date: Date, now: number): string {
  const hours = Math.floor(Math.max(0, now - date.getTime()) / 3_600_000);
  if (hours < 1) return "menos de 1 hora";
  if (hours < 24) return `${hours} ${hours === 1 ? "hora" : "horas"}`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? "dia" : "dias"}`;
}
