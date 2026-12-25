import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, evidence, findings, runs } from '@/db/schema';
import {
  emptySeverityCounts,
  isUuid,
  normalizeSeverity,
  severityAliases,
  severityFromRank,
  type FindingSeverity,
  type SeverityCounts,
} from './shared';

/**
 * Rank de severidade no SQL: 0=crítica, 1=alta, 2=média, 3=baixa.
 * Desconhecidas caem em baixa para nunca desaparecerem da lista.
 */
export const findingSeverityRank = sql<number>`case lower(${findings.severity})
  when 'critical' then 0
  when 'crit' then 0
  when 'high' then 1
  when 'medium' then 2
  when 'med' then 2
  when 'low' then 3
  when 'info' then 3
  else 3
end`;

export interface FindingsCursor {
  rank: number;
  startedAt: string;
  id: string;
}

export class InvalidFindingsCursorError extends Error {
  constructor() {
    super('Invalid cursor');
    this.name = 'InvalidFindingsCursorError';
  }
}

export function encodeFindingsCursor(cursor: FindingsCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeFindingsCursor(raw: string): FindingsCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
  } catch {
    throw new InvalidFindingsCursorError();
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new InvalidFindingsCursorError();
  }
  const data = parsed as Record<string, unknown>;
  const rank = data.rank;
  const startedAt = data.startedAt;
  const id = data.id;
  if (
    typeof rank !== 'number' ||
    !Number.isInteger(rank) ||
    rank < 0 ||
    rank > 3 ||
    typeof startedAt !== 'string' ||
    Number.isNaN(new Date(startedAt).getTime()) ||
    typeof id !== 'string' ||
    !isUuid(id)
  ) {
    throw new InvalidFindingsCursorError();
  }
  return { rank, startedAt, id };
}

export interface ListFindingsOptions {
  severity?: FindingSeverity | undefined;
  assetId?: string | undefined;
  runId?: string | undefined;
  /** 1–100; o chamador normaliza. */
  limit?: number | undefined;
  cursor?: string | null | undefined;
}

export interface FindingListItem {
  id: string;
  runId: string;
  assetId: string;
  assetValue: string;
  severity: FindingSeverity;
  title: string;
  endpoint: string;
  cwe: string[];
  cve: string[];
  confidence: string;
  /** Data do run de origem (o schema de findings não tem timestamp próprio). */
  discoveredAt: Date;
}

export interface FindingsPage {
  findings: FindingListItem[];
  nextCursor: string | null;
}

function clampLimit(raw: number | undefined): number {
  if (!raw || Number.isNaN(raw)) return 50;
  return Math.max(1, Math.min(100, Math.trunc(raw)));
}

/**
 * Lista achados por severidade (crítica→baixa) e data do run (desc).
 * Paginação por cursor opaco: rank + started_at + id (desempate estável).
 */
export async function listFindings(
  orgId: string,
  options: ListFindingsOptions = {},
): Promise<FindingsPage> {
  const limit = clampLimit(options.limit);
  const cursor = options.cursor ? decodeFindingsCursor(options.cursor) : null;

  const conditions = [eq(findings.orgId, orgId), eq(runs.orgId, orgId)];
  if (options.severity) {
    conditions.push(inArray(sql`lower(${findings.severity})`, severityAliases(options.severity)));
  }
  if (options.assetId) {
    conditions.push(eq(runs.assetId, options.assetId));
  }
  if (options.runId) {
    conditions.push(eq(findings.runId, options.runId));
  }
  if (cursor) {
    const startedAt = new Date(cursor.startedAt);
    conditions.push(sql`(
      ${findingSeverityRank} > ${cursor.rank}
      OR (
        ${findingSeverityRank} = ${cursor.rank}
        AND (
          ${runs.startedAt} < ${startedAt}
          OR (${runs.startedAt} = ${startedAt} AND ${findings.id} < ${cursor.id})
        )
      )
    )`);
  }

  const rows = await withTenant(orgId, async (tx) =>
    tx
      .select({
        id: findings.id,
        runId: findings.runId,
        assetId: assets.id,
        assetValue: assets.value,
        severity: findings.severity,
        title: findings.title,
        endpoint: findings.endpoint,
        cwe: findings.cwe,
        cve: findings.cve,
        confidence: findings.confidence,
        discoveredAt: runs.startedAt,
        rank: findingSeverityRank,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(and(...conditions))
      .orderBy(asc(findingSeverityRank), desc(runs.startedAt), desc(findings.id))
      .limit(limit + 1),
  );

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeFindingsCursor({
          rank: Number(last.rank),
          startedAt: last.discoveredAt.toISOString(),
          id: last.id,
        })
      : null;

  return {
    findings: page.map((row) => ({
      id: row.id,
      runId: row.runId,
      assetId: row.assetId,
      assetValue: row.assetValue,
      severity: normalizeSeverity(row.severity),
      title: row.title,
      endpoint: row.endpoint,
      cwe: row.cwe,
      cve: row.cve,
      confidence: row.confidence,
      discoveredAt: row.discoveredAt,
    })),
    nextCursor,
  };
}

export interface FindingAsset {
  id: string;
  kind: string;
  value: string;
  verifiedAt: Date | null;
}

export interface FindingRun {
  id: string;
  state: string;
  startedAt: Date;
  finishedAt: Date | null;
  counters: Record<string, number>;
}

export interface FindingEvidenceItem {
  path: string;
  sha256: string;
  bytes: number | null;
  mime: string | null;
}

export interface FindingDetail {
  finding: {
    id: string;
    runId: string;
    severity: FindingSeverity;
    cwe: string[];
    cve: string[];
    endpoint: string;
    confidence: string;
    title: string;
    evidencePath: string;
    description: string | null;
    impact: string | null;
    remediation: string | null;
    detail: Record<string, unknown>;
    discoveredAt: Date;
  };
  asset: FindingAsset;
  run: FindingRun;
  evidence: FindingEvidenceItem[];
}

/** Normaliza caminho de evidência para nunca vazar diretórios absolutos do servidor. */
export function publicEvidencePath(rawPath: string, runId: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return '';
  const normalized = trimmed.replace(/\\/g, '/');
  if (!normalized.startsWith('/') && !/^[A-Za-z]:\//.test(normalized)) {
    return normalized;
  }
  const marker = `/${runId}/`;
  const idx = normalized.lastIndexOf(marker);
  if (idx >= 0) {
    const rel = normalized.slice(idx + marker.length);
    if (rel) return rel;
  }
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] ?? '';
}

/** Detalhe completo de um achado. `null` quando não existe na org (RLS). */
export async function getFindingDetail(
  orgId: string,
  findingId: string,
): Promise<FindingDetail | null> {
  if (!isUuid(findingId)) return null;

  return withTenant(orgId, async (tx) => {
    const [row] = await tx
      .select({
        id: findings.id,
        runId: findings.runId,
        severity: findings.severity,
        cwe: findings.cwe,
        cve: findings.cve,
        endpoint: findings.endpoint,
        confidence: findings.confidence,
        title: findings.title,
        evidencePath: findings.evidencePath,
        description: findings.description,
        impact: findings.impact,
        remediation: findings.remediation,
        detail: findings.detail,
        discoveredAt: runs.startedAt,
        runState: runs.state,
        runFinishedAt: runs.finishedAt,
        runCounters: runs.counters,
        assetId: assets.id,
        assetKind: assets.kind,
        assetValue: assets.value,
        assetVerifiedAt: assets.verifiedAt,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(and(eq(findings.id, findingId), eq(findings.orgId, orgId)))
      .limit(1);

    if (!row) return null;

    const evidenceRows = await tx
      .select({
        path: evidence.path,
        sha256: evidence.sha256,
        bytes: evidence.bytes,
        mime: evidence.mime,
      })
      .from(evidence)
      .where(and(eq(evidence.orgId, orgId), eq(evidence.findingId, findingId)))
      .orderBy(asc(evidence.path));

    return {
      finding: {
        id: row.id,
        runId: row.runId,
        severity: normalizeSeverity(row.severity),
        cwe: row.cwe,
        cve: row.cve,
        endpoint: row.endpoint,
        confidence: row.confidence,
        title: row.title,
        evidencePath: publicEvidencePath(row.evidencePath, row.runId),
        description: row.description,
        impact: row.impact,
        remediation: row.remediation,
        detail: row.detail,
        discoveredAt: row.discoveredAt,
      },
      asset: {
        id: row.assetId,
        kind: row.assetKind,
        value: row.assetValue,
        verifiedAt: row.assetVerifiedAt,
      },
      run: {
        id: row.runId,
        state: row.runState,
        startedAt: row.discoveredAt,
        finishedAt: row.runFinishedAt,
        counters: row.runCounters,
      },
      evidence: evidenceRows.map((item) => ({
        ...item,
        path: publicEvidencePath(item.path, row.runId),
      })),
    };
  });
}

/** Contadores por severidade da org (opcionalmente limitados a um alvo). */
export async function getFindingSeverityCounts(
  orgId: string,
  assetId?: string | undefined,
): Promise<SeverityCounts> {
  const conditions = [eq(findings.orgId, orgId), eq(runs.orgId, orgId)];
  if (assetId) conditions.push(eq(runs.assetId, assetId));

  const rows = await withTenant(orgId, async (tx) =>
    tx
      .select({
        rank: findingSeverityRank,
        count: sql<number>`count(*)::int`,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .where(and(...conditions))
      .groupBy(findingSeverityRank),
  );

  const counts = emptySeverityCounts();
  for (const row of rows) {
    const severity = severityFromRank(Number(row.rank));
    const value = Number(row.count);
    counts[severity] += value;
    counts.total += value;
  }
  return counts;
}
