/**
 * Utilitários puros e contratos de tipo do painel operacional `/admin`.
 * Zero imports externos — compatível com execução direta via `node --test`.
 */

export const STALE_QUEUE_THRESHOLD_SECONDS = 900;
export const REASON_MIN_LENGTH = 3;
export const REASON_MAX_LENGTH = 200;
export const MAX_CREDIT_AMOUNT = 2_147_483_647;
export const API_MAX_ADJUSTMENT = 1_000_000;

export interface AdminOrgListItem {
  id: string;
  name: string;
  slug: string;
  balance: number;
  runs30d: number;
  lastRun: { at: string; state: string } | null;
  createdAt: string;
}

export interface AdminOrgsPageData {
  items: AdminOrgListItem[];
  nextCursor: string | null;
}

export interface AdminRunListItem {
  id: string;
  orgId: string;
  orgName: string;
  assetId: string;
  target: string;
  state: string;
  profile: string;
  startedAt: string;
  ageSeconds: number;
  authorizationId: string | null;
}

export interface AdminRunsPageData {
  items: AdminRunListItem[];
  nextCursor: string | null;
}

export interface AdminOrgDetailData {
  org: {
    id: string;
    name: string;
    slug: string;
    createdAt: string;
  };
  wallet: {
    balance: number;
    updatedAt: string | null;
  };
  members: {
    id: string;
    email: string;
    role: string;
    createdAt: string;
  }[];
  assets: {
    id: string;
    kind: string;
    value: string;
    verifiedAt: string | null;
    verifiedChannel: string | null;
    verificationExpiresAt: string | null;
    createdAt: string;
    authorization: {
      windowFrom: string;
      windowTo: string;
      revokedAt: string | null;
      maxRps: number;
    } | null;
  }[];
  runs: {
    id: string;
    assetId: string;
    target: string;
    state: string;
    profile: string;
    mode: string;
    startedAt: string;
    finishedAt: string | null;
    findingsCount: number;
  }[];
  findingsSummary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    total: number;
  };
  creditTransactions: {
    id: string;
    kind: string;
    delta: number;
    balanceAfter: number;
    reference: string | null;
    createdAt: string;
  }[];
  auditEntries: {
    id: string;
    action: string;
    actorEmail: string | null;
    payload: Record<string, unknown>;
    createdAt: string;
  }[];
}

export type OrgCrmSegment =
  | "all"
  | "running"
  | "active"
  | "zero_balance"
  | "new"
  | "dormant";

export type OrgCrmSort =
  | "newest"
  | "oldest"
  | "balance_desc"
  | "balance_asc"
  | "runs_desc"
  | "name_asc";

export type OrgHealthStatus =
  | "running"
  | "active"
  | "zero_balance"
  | "new"
  | "dormant";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function isAdminOrgsPageData(value: unknown): value is AdminOrgsPageData {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) return false;
  if (value.nextCursor !== null && typeof value.nextCursor !== "string") return false;
  return value.items.every(
    (item) =>
      isPlainRecord(item) &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.slug === "string" &&
      isFiniteNumber(item.balance) &&
      isFiniteNumber(item.runs30d) &&
      typeof item.createdAt === "string",
  );
}

export function isAdminRunsPageData(value: unknown): value is AdminRunsPageData {
  if (!isPlainRecord(value) || !Array.isArray(value.items)) return false;
  if (value.nextCursor !== null && typeof value.nextCursor !== "string") return false;
  return value.items.every(
    (item) =>
      isPlainRecord(item) &&
      typeof item.id === "string" &&
      typeof item.orgId === "string" &&
      typeof item.orgName === "string" &&
      typeof item.target === "string" &&
      typeof item.state === "string" &&
      isFiniteNumber(item.ageSeconds),
  );
}

export function isAdminOrgDetailData(value: unknown): value is AdminOrgDetailData {
  if (!isPlainRecord(value)) return false;
  return (
    isPlainRecord(value.org) &&
    typeof value.org.id === "string" &&
    typeof value.org.name === "string" &&
    isPlainRecord(value.wallet) &&
    isFiniteNumber(value.wallet.balance) &&
    Array.isArray(value.members) &&
    Array.isArray(value.assets) &&
    Array.isArray(value.runs) &&
    isPlainRecord(value.findingsSummary) &&
    Array.isArray(value.creditTransactions) &&
    Array.isArray(value.auditEntries)
  );
}

export function deriveOrgHealth(
  org: AdminOrgListItem,
  activeQueueOrgIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
): OrgHealthStatus {
  if (
    activeQueueOrgIds.has(org.id) ||
    org.lastRun?.state === "pending" ||
    org.lastRun?.state === "running"
  ) {
    return "running";
  }
  if (org.runs30d > 0 && org.balance > 0) {
    return "active";
  }
  if (org.balance <= 0) {
    return "zero_balance";
  }
  const createdMs = Date.parse(org.createdAt);
  if (Number.isFinite(createdMs) && nowMs - createdMs <= SEVEN_DAYS_MS && org.lastRun === null) {
    return "new";
  }
  return "dormant";
}

export function matchesOrgSegment(
  org: AdminOrgListItem,
  segment: OrgCrmSegment,
  activeQueueOrgIds: ReadonlySet<string>,
  nowMs: number = Date.now(),
): boolean {
  if (segment === "all") return true;
  if (segment === "zero_balance") return org.balance <= 0;
  if (segment === "running") {
    return (
      activeQueueOrgIds.has(org.id) ||
      org.lastRun?.state === "pending" ||
      org.lastRun?.state === "running"
    );
  }
  if (segment === "active") return org.runs30d > 0;
  if (segment === "new") {
    const createdMs = Date.parse(org.createdAt);
    return Number.isFinite(createdMs) && nowMs - createdMs <= SEVEN_DAYS_MS;
  }
  return org.runs30d === 0 && deriveOrgHealth(org, activeQueueOrgIds, nowMs) === "dormant";
}

export function filterAndSortOrgs(
  orgs: readonly AdminOrgListItem[],
  opts: {
    query: string;
    segment: OrgCrmSegment;
    sort: OrgCrmSort;
    activeQueueOrgIds: ReadonlySet<string>;
    nowMs?: number;
  },
): AdminOrgListItem[] {
  const nowMs = opts.nowMs ?? Date.now();
  const q = opts.query.trim().toLowerCase();

  const filtered = orgs.filter((org) => {
    if (!matchesOrgSegment(org, opts.segment, opts.activeQueueOrgIds, nowMs)) {
      return false;
    }
    if (!q) return true;
    return (
      org.name.toLowerCase().includes(q) ||
      org.slug.toLowerCase().includes(q) ||
      org.id.toLowerCase().includes(q)
    );
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (opts.sort === "balance_desc") return b.balance - a.balance || a.name.localeCompare(b.name, "pt-BR");
    if (opts.sort === "balance_asc") return a.balance - b.balance || a.name.localeCompare(b.name, "pt-BR");
    if (opts.sort === "runs_desc") return b.runs30d - a.runs30d || b.balance - a.balance;
    if (opts.sort === "name_asc") return a.name.localeCompare(b.name, "pt-BR");
    if (opts.sort === "oldest") return Date.parse(a.createdAt) - Date.parse(b.createdAt);
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });
  return sorted;
}

export function formatShortDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(ms));
}

export function formatRelativeAge(iso: string, nowMs: number = Date.now()): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return "agora";
  if (diffSec < 3600) return `há ${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `há ${Math.floor(diffSec / 3600)}h`;
  return `há ${Math.floor(diffSec / 86400)}d`;
}

export function csvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildOrgsCsv(
  orgs: readonly AdminOrgListItem[],
  activeQueueOrgIds: ReadonlySet<string>,
): string {
  const header = ["id", "nome", "slug", "status", "saldo_creditos", "runs_30d", "ultimo_run_estado", "ultimo_run_em", "criado_em"];
  const rows = orgs.map((org) => [
    org.id,
    org.name,
    org.slug,
    deriveOrgHealth(org, activeQueueOrgIds),
    org.balance,
    org.runs30d,
    org.lastRun?.state ?? "",
    org.lastRun?.at ?? "",
    org.createdAt,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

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
