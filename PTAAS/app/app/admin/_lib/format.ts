/**
 * Utilitários puros e contratos de tipo do painel operacional `/admin`.
 * Zero imports externos — compatível com execução direta via `node --test`.
 */

export const STALE_QUEUE_THRESHOLD_SECONDS = 900;
export const REASON_MIN_LENGTH = 3;
export const REASON_MAX_LENGTH = 200;
export const MAX_CREDIT_AMOUNT = 2_147_483_647;

export interface AdminOverviewData {
  generatedAt: string;
  orgs: number;
  users: number;
  runsByState: Record<string, number>;
  runs24h: number;
  oldestPendingSeconds: number;
  creditsSettled24h: number;
}

export interface RunStateEntry {
  state: string;
  count: number;
}

export type CreditDirection = "grant" | "revoke";

export type CreditFormField = "orgId" | "amount" | "reason";

export interface CreditFormValues {
  orgId: string;
  direction: CreditDirection;
  amount: string;
  reason: string;
}

export interface CreditFormErrors {
  orgId?: string | undefined;
  amount?: string | undefined;
  reason?: string | undefined;
}

export interface ValidatedCreditPayload {
  orgId: string;
  delta: number;
  reason: string;
}

export type CreditFormValidationResult =
  | {
      ok: true;
      payload: ValidatedCreditPayload;
      errors: CreditFormErrors;
      firstInvalidField: null;
    }
  | {
      ok: false;
      payload: null;
      errors: CreditFormErrors;
      firstInvalidField: CreditFormField;
    };

const INT_FORMATTER = new Intl.NumberFormat("pt-BR", {
  maximumFractionDigits: 0,
});

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const POSITIVE_INT_RE = /^[1-9]\d*$/;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function isAdminOverviewData(value: unknown): value is AdminOverviewData {
  if (!isPlainRecord(value)) return false;

  if (typeof value.generatedAt !== "string" || value.generatedAt.trim().length === 0) {
    return false;
  }

  if (
    !isFiniteNumber(value.orgs) ||
    !isFiniteNumber(value.users) ||
    !isFiniteNumber(value.runs24h) ||
    !isFiniteNumber(value.oldestPendingSeconds) ||
    !isFiniteNumber(value.creditsSettled24h)
  ) {
    return false;
  }

  if (!isPlainRecord(value.runsByState)) return false;

  for (const count of Object.values(value.runsByState)) {
    if (!isFiniteNumber(count)) return false;
  }

  return true;
}

export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value);
  return INT_FORMATTER.format(rounded === 0 ? 0 : rounded);
}

export function isQueueStale(oldestPendingSeconds: number): boolean {
  return (
    Number.isFinite(oldestPendingSeconds) &&
    oldestPendingSeconds > STALE_QUEUE_THRESHOLD_SECONDS
  );
}

export function formatPendingAge(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0 s";
  const total = Math.floor(seconds);
  if (total === 0) return "0 s";
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    const minutes = Math.floor(total / 60);
    const remainingSeconds = total % 60;
    return `${minutes}m ${String(remainingSeconds).padStart(2, "0")}s`;
  }
  const hours = Math.floor(total / 3600);
  const remainingMinutes = Math.floor((total % 3600) / 60);
  return `${hours}h ${String(remainingMinutes).padStart(2, "0")}m`;
}

export function formatPendingNote(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "fila livre";
  const total = Math.floor(seconds);
  if (total === 0) return "fila livre";
  if (isQueueStale(seconds)) {
    return `acima de 15m · ${formatInt(total)} s`;
  }
  return `${formatInt(total)} s · limite 15m`;
}

export function normalizeRunsByState(
  runsByState: Record<string, number>,
): { entries: RunStateEntry[]; total: number } {
  const entries: RunStateEntry[] = [];
  let total = 0;

  for (const [state, rawCount] of Object.entries(runsByState)) {
    if (!Number.isFinite(rawCount)) continue;
    const count = rawCount === 0 ? 0 : rawCount;
    entries.push({ state, count });
    total += count;
  }

  entries.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.state.localeCompare(b.state, "pt-BR");
  });

  return { entries, total };
}

export function isValidUuid(raw: string): boolean {
  return UUID_RE.test(raw.trim());
}

export function parsePositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!POSITIVE_INT_RE.test(trimmed)) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed <= 0 || parsed > MAX_CREDIT_AMOUNT) {
    return null;
  }
  return parsed;
}

export function computeSignedDelta(
  direction: CreditDirection,
  rawAmount: string,
): number | null {
  const amount = parsePositiveInt(rawAmount);
  if (amount === null) return null;
  return direction === "grant" ? amount : -amount;
}

export function validateCreditForm(
  values: CreditFormValues,
): CreditFormValidationResult {
  const errors: CreditFormErrors = {};

  const trimmedOrgId = values.orgId.trim();
  if (trimmedOrgId.length === 0) {
    errors.orgId = "Informe o UUID da organização.";
  } else if (!isValidUuid(trimmedOrgId)) {
    errors.orgId =
      "Informe um UUID válido (ex.: 00000000-0000-0000-0000-000000000000).";
  }

  const trimmedAmount = values.amount.trim();
  const delta = computeSignedDelta(values.direction, trimmedAmount);
  if (trimmedAmount.length === 0) {
    errors.amount = "Informe a quantidade de créditos.";
  } else if (delta === null) {
    errors.amount = "Informe um número inteiro maior ou igual a 1.";
  }

  const trimmedReason = values.reason.trim();
  if (trimmedReason.length === 0) {
    errors.reason = "Informe o motivo do ajuste.";
  } else if (trimmedReason.length < REASON_MIN_LENGTH) {
    errors.reason = `O motivo precisa ter pelo menos ${REASON_MIN_LENGTH} caracteres.`;
  } else if (trimmedReason.length > REASON_MAX_LENGTH) {
    errors.reason = `O motivo deve ter no máximo ${REASON_MAX_LENGTH} caracteres.`;
  }

  const firstInvalidField: CreditFormField | null =
    errors.orgId !== undefined
      ? "orgId"
      : errors.amount !== undefined
        ? "amount"
        : errors.reason !== undefined
          ? "reason"
          : null;

  if (firstInvalidField !== null || delta === null) {
    return {
      ok: false,
      payload: null,
      errors,
      firstInvalidField: firstInvalidField ?? "amount",
    };
  }

  return {
    ok: true,
    payload: {
      orgId: trimmedOrgId,
      delta,
      reason: trimmedReason,
    },
    errors: {},
    firstInvalidField: null,
  };
}
