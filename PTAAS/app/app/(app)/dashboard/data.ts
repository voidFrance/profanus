import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, findings, runs } from '@/db/schema';

export type Severity = 'crit' | 'high' | 'med' | 'low';

const SEVERITY_RANK: Record<string, number> = {
  crit: 4,
  critical: 4,
  high: 3,
  med: 2,
  medium: 2,
  low: 1,
};

function toSeverity(raw: string): Severity | null {
  const value = raw.trim().toLowerCase();
  if (value === 'critical') return 'crit';
  if (value === 'medium') return 'med';
  if (value === 'crit' || value === 'high' || value === 'low') return value;
  return null;
}

function maxSeverity(values: string[]): Severity | null {
  let best: Severity | null = null;
  let bestRank = 0;
  for (const raw of values) {
    const rank = SEVERITY_RANK[raw.trim().toLowerCase()] ?? 0;
    const normalized = toSeverity(raw);
    if (normalized && rank > bestRank) {
      best = normalized;
      bestRank = rank;
    }
  }
  return best;
}

export interface DashboardAsset {
  id: string;
  value: string;
  kind: string;
  verifiedAt: Date | null;
  maxSeverity: Severity | null;
}

export interface DashboardRun {
  id: string;
  assetId: string;
  assetValue: string;
  state: string;
  startedAt: Date;
  finishedAt: Date | null;
  findingsCount: number;
  critCount: number;
}

export interface AttentionFinding {
  id: string;
  title: string;
  assetValue: string;
  /** Início do run que o detectou: a idade do achado na fila. */
  detectedAt: Date;
}

export interface DashboardData {
  assetsTotal: number;
  verifiedCount: number;
  pendingCount: number;
  openFindings: number;
  critFindings: number;
  attention: AttentionFinding[];
  assets: DashboardAsset[];
  lastRun: DashboardRun | null;
}

/**
 * O que o painel mostra, lido sob RLS com `app.org_id`.
 * Sem números de vaidade: alvos, achados abertos, críticos e o último run.
 * As contagens de achados não têm estado no schema: abertos = todos os registados.
 */
export async function loadDashboard(orgId: string): Promise<DashboardData> {
  return withTenant(orgId, async (tx) => {
    const assetRows = await tx
      .select({
        id: assets.id,
        value: assets.value,
        kind: assets.kind,
        verifiedAt: assets.verifiedAt,
      })
      .from(assets)
      .where(eq(assets.orgId, orgId))
      .orderBy(desc(assets.createdAt));

    const severityTotals = await tx
      .select({
        severity: findings.severity,
        n: sql<number>`count(*)::int`,
      })
      .from(findings)
      .where(eq(findings.orgId, orgId))
      .groupBy(findings.severity);

    const severityByAsset = await tx
      .select({
        assetId: runs.assetId,
        severity: findings.severity,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .where(eq(runs.orgId, orgId))
      .groupBy(runs.assetId, findings.severity);

    let openFindings = 0;
    let critFindings = 0;
    for (const row of severityTotals) {
      openFindings += Number(row.n);
      if (toSeverity(row.severity) === 'crit') critFindings += Number(row.n);
    }

    const severitiesByAsset = new Map<string, string[]>();
    for (const row of severityByAsset) {
      const bucket = severitiesByAsset.get(row.assetId) ?? [];
      bucket.push(row.severity);
      severitiesByAsset.set(row.assetId, bucket);
    }

    const lastRows = await tx
      .select({
        id: runs.id,
        assetId: runs.assetId,
        assetValue: assets.value,
        state: runs.state,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
      })
      .from(runs)
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(eq(runs.orgId, orgId))
      .orderBy(desc(runs.startedAt), desc(runs.id))
      .limit(1);

    const lastRow = lastRows[0] ?? null;
    let lastRun: DashboardRun | null = null;

    if (lastRow) {
      const counts = await tx
        .select({
          severity: findings.severity,
          n: sql<number>`count(*)::int`,
        })
        .from(findings)
        .where(
          and(eq(findings.orgId, orgId), eq(findings.runId, lastRow.id)),
        )
        .groupBy(findings.severity);

      let total = 0;
      let crit = 0;
      for (const row of counts) {
        total += Number(row.n);
        if (toSeverity(row.severity) === 'crit') crit += Number(row.n);
      }

      lastRun = {
        ...lastRow,
        findingsCount: total,
        critCount: crit,
      };
    }

    const attentionRows = await tx
      .select({
        id: findings.id,
        title: findings.title,
        assetValue: assets.value,
        detectedAt: runs.startedAt,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(
        and(
          eq(findings.orgId, orgId),
          inArray(findings.severity, ['critical', 'crit']),
        ),
      )
      .orderBy(asc(runs.startedAt), asc(findings.id))
      .limit(3);

    const pendingCount = assetRows.filter((asset) => asset.verifiedAt === null).length;

    return {
      assetsTotal: assetRows.length,
      verifiedCount: assetRows.length - pendingCount,
      pendingCount,
      openFindings,
      critFindings,
      attention: attentionRows,
      assets: assetRows.map((asset) => ({
        ...asset,
        maxSeverity: maxSeverity(severitiesByAsset.get(asset.id) ?? []),
      })),
      lastRun,
    };
  });
}
