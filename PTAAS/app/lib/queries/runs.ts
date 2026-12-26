import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, auditLog, coverage, creditReservations, findings, phases, runs } from '@/db/schema';
import { findingSeverityRank } from './findings';
import {
  normalizeRunState,
  normalizeSeverity,
  severityFromRank,
  type FindingSeverity,
  type RunState,
} from './shared';

export interface RunListItem {
  id: string;
  assetId: string;
  assetValue: string;
  state: RunState;
  startedAt: Date;
  finishedAt: Date | null;
  counters: Record<string, number>;
  findingsCount: number;
  critCount: number;
}

export interface RunStateCounts {
  pending: number;
  running: number;
  done: number;
  error: number;
  total: number;
}

export interface RunPhaseItem {
  id: string;
  name: string;
  ordinal: number;
  state: RunState;
  startedAt: Date | null;
  finishedAt: Date | null;
  counters: Record<string, number>;
}

export interface RunCoverageItem {
  id: string;
  stage: string;
  tested: number;
  skipped: number;
  note: string | null;
}

export interface RunFindingItem {
  id: string;
  severity: FindingSeverity;
  title: string;
  endpoint: string;
  cwe: string[];
  cve: string[];
  confidence: string;
}

export interface RunFailureInfo {
  codes: string[];
  missingStages: string[];
  engineExitCode: number | null;
  occurredAt: Date | null;
}

export interface RunCreditInfo {
  amount: number;
  state: 'reserved' | 'settled' | 'refunded';
  settledAt: Date | null;
}

export interface RunDetail {
  run: {
    id: string;
    assetId: string;
    state: RunState;
    startedAt: Date;
    finishedAt: Date | null;
    counters: Record<string, number>;
  };
  asset: {
    id: string;
    kind: string;
    value: string;
    verifiedAt: Date | null;
  };
  phases: RunPhaseItem[];
  coverage: RunCoverageItem[];
  findings: RunFindingItem[];
  findingsCount: number;
  critCount: number;
  failure: RunFailureInfo | null;
  credit: RunCreditInfo | null;
}

const RUN_LIMIT = 100;

function countsFor(
  rows: Array<{ runId: string; rank: number; count: number }>,
): Map<string, { total: number; crit: number }> {
  const map = new Map<string, { total: number; crit: number }>();
  for (const row of rows) {
    const count = Number(row.count);
    const current = map.get(row.runId) ?? { total: 0, crit: 0 };
    current.total += count;
    if (severityFromRank(Number(row.rank)) === 'crit') current.crit += count;
    map.set(row.runId, current);
  }
  return map;
}

/** Lista de runs da org, mais recentes primeiro, com contagem real de achados. */
export async function listRuns(
  orgId: string,
  options: { state?: RunState | undefined; limit?: number | undefined } = {},
): Promise<RunListItem[]> {
  const limit = Math.max(1, Math.min(RUN_LIMIT, Math.trunc(options.limit ?? RUN_LIMIT)));

  return withTenant(orgId, async (tx) => {
    const conditions = [eq(runs.orgId, orgId)];
    if (options.state) conditions.push(eq(runs.state, options.state));

    const rows = await tx
      .select({
        id: runs.id,
        assetId: assets.id,
        assetValue: assets.value,
        state: runs.state,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
        counters: runs.counters,
      })
      .from(runs)
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(and(...conditions))
      .orderBy(desc(runs.startedAt), desc(runs.id))
      .limit(limit);

    const ids = rows.map((row) => row.id);
    const countRows = ids.length
      ? await tx
          .select({
            runId: findings.runId,
            rank: findingSeverityRank,
            count: sql<number>`count(*)::int`,
          })
          .from(findings)
          .where(and(eq(findings.orgId, orgId), inArray(findings.runId, ids)))
          .groupBy(findings.runId, findingSeverityRank)
      : [];

    const countMap = countsFor(
      countRows.map((row) => ({
        runId: row.runId,
        rank: Number(row.rank),
        count: Number(row.count),
      })),
    );

    return rows.map((row) => {
      const count = countMap.get(row.id) ?? { total: 0, crit: 0 };
      return {
        id: row.id,
        assetId: row.assetId,
        assetValue: row.assetValue,
        state: normalizeRunState(row.state),
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        counters: row.counters,
        findingsCount: count.total,
        critCount: count.crit,
      };
    });
  });
}

/** Contadores por estado para os filtros da lista de runs. */
export async function getRunStateCounts(orgId: string): Promise<RunStateCounts> {
  const rows = await withTenant(orgId, async (tx) =>
    tx
      .select({ state: runs.state, count: sql<number>`count(*)::int` })
      .from(runs)
      .where(eq(runs.orgId, orgId))
      .groupBy(runs.state),
  );

  const counts: RunStateCounts = {
    pending: 0,
    running: 0,
    done: 0,
    error: 0,
    total: 0,
  };
  for (const row of rows) {
    const value = Number(row.count);
    counts[normalizeRunState(row.state)] += value;
    counts.total += value;
  }
  return counts;
}

/** Run + alvo + fases E0–E5 + cobertura + achados do run. */
export async function getRunDetail(orgId: string, runId: string): Promise<RunDetail | null> {
  return withTenant(orgId, async (tx) => {
    const [row] = await tx
      .select({
        id: runs.id,
        assetId: assets.id,
        assetKind: assets.kind,
        assetValue: assets.value,
        assetVerifiedAt: assets.verifiedAt,
        state: runs.state,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
        counters: runs.counters,
      })
      .from(runs)
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(and(eq(runs.id, runId), eq(runs.orgId, orgId)))
      .limit(1);

    if (!row) return null;

    const phaseRows = await tx
      .select({
        id: phases.id,
        name: phases.name,
        ordinal: phases.ordinal,
        state: phases.state,
        startedAt: phases.startedAt,
        finishedAt: phases.finishedAt,
        counters: phases.counters,
      })
      .from(phases)
      .where(and(eq(phases.orgId, orgId), eq(phases.runId, runId)))
      .orderBy(asc(phases.ordinal), asc(phases.name));

    const coverageRows = await tx
      .select({
        id: coverage.id,
        stage: coverage.stage,
        tested: coverage.tested,
        skipped: coverage.skipped,
        note: coverage.note,
      })
      .from(coverage)
      .where(eq(coverage.runId, runId))
      .orderBy(asc(coverage.stage));

    const countRows = await tx
      .select({
        rank: findingSeverityRank,
        count: sql<number>`count(*)::int`,
      })
      .from(findings)
      .where(and(eq(findings.orgId, orgId), eq(findings.runId, runId)))
      .groupBy(findingSeverityRank);

    const findingRows = await tx
      .select({
        id: findings.id,
        severity: findings.severity,
        title: findings.title,
        endpoint: findings.endpoint,
        cwe: findings.cwe,
        cve: findings.cve,
        confidence: findings.confidence,
      })
      .from(findings)
      .where(and(eq(findings.orgId, orgId), eq(findings.runId, runId)))
      .orderBy(asc(findingSeverityRank), desc(findings.id))
      .limit(100);

    let findingsCount = 0;
    let critCount = 0;
    for (const count of countRows) {
      const value = Number(count.count);
      findingsCount += value;
      if (severityFromRank(Number(count.rank)) === 'crit') critCount += value;
    }

    let failure: RunFailureInfo | null = null;
    if (normalizeRunState(row.state) === 'error') {
      const [auditRow] = await tx
        .select({
          payload: auditLog.payload,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.orgId, orgId),
            eq(auditLog.action, 'run.callback'),
            sql`${auditLog.payload}->>'runId' = ${runId}`,
            sql`(${auditLog.payload}->>'final')::boolean = true`,
          ),
        )
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(1);

      const payload = auditRow?.payload ?? {};
      const codes = Array.isArray(payload.failures)
        ? payload.failures.filter((x): x is string => typeof x === 'string' && x.length > 0)
        : [];
      const missingStages = Array.isArray(payload.missingStages)
        ? payload.missingStages.filter((x): x is string => typeof x === 'string' && x.length > 0)
        : [];
      const exitRaw = row.counters?.engine_exit_code;
      failure = {
        codes,
        missingStages,
        engineExitCode: typeof exitRaw === 'number' && Number.isFinite(exitRaw) ? exitRaw : null,
        occurredAt: auditRow?.createdAt ?? row.finishedAt ?? null,
      };
    }

    const [reservationRow] = await tx
      .select({
        amount: creditReservations.amount,
        state: creditReservations.state,
        settledAt: creditReservations.settledAt,
      })
      .from(creditReservations)
      .where(and(eq(creditReservations.orgId, orgId), eq(creditReservations.runId, runId)))
      .limit(1);

    const credit: RunCreditInfo | null =
      reservationRow &&
      (reservationRow.state === 'reserved' ||
        reservationRow.state === 'settled' ||
        reservationRow.state === 'refunded')
        ? {
            amount: Number(reservationRow.amount),
            state: reservationRow.state,
            settledAt: reservationRow.settledAt,
          }
        : null;

    return {
      run: {
        id: row.id,
        assetId: row.assetId,
        state: normalizeRunState(row.state),
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        counters: row.counters,
      },
      asset: {
        id: row.assetId,
        kind: row.assetKind,
        value: row.assetValue,
        verifiedAt: row.assetVerifiedAt,
      },
      phases: phaseRows.map((phase) => ({
        id: phase.id,
        name: phase.name,
        ordinal: phase.ordinal,
        state: normalizeRunState(phase.state),
        startedAt: phase.startedAt,
        finishedAt: phase.finishedAt,
        counters: phase.counters,
      })),
      coverage: coverageRows,
      findings: findingRows.map((finding) => ({
        id: finding.id,
        severity: normalizeSeverity(finding.severity),
        title: finding.title,
        endpoint: finding.endpoint,
        cwe: finding.cwe,
        cve: finding.cve,
        confidence: finding.confidence,
      })),
      findingsCount,
      critCount,
      failure,
      credit,
    };
  });
}
