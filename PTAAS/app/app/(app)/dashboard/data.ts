import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, findings, runs } from '@/db/schema';
import {
  emptySeverityCounts,
  normalizeSeverity,
  type SeverityCounts,
} from '@/lib/queries/shared';
import { listRuns, type RunListItem } from '@/lib/queries/runs';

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
  /** Mesma agregação de findings, sem uma segunda consulta para o modo CEO. */
  severityCounts: SeverityCounts;
  /** Ultimas varreduras com veredito, para o painel do cliente. */
  recentRuns: RunListItem[];
}

/**
 * O que o painel mostra, lido sob RLS com `app.org_id`.
 * Sem números de vaidade: alvos, achados abertos, críticos e o último run.
 * As contagens de achados não têm estado no schema: abertos = todos os registados.
 */
export async function loadDashboard(orgId: string): Promise<DashboardData> {
  const base = await withTenant(orgId, async (tx) => {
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

    // Uma varredura de findings alimenta as duas leituras: totais da org e
    // severidade por alvo. Antes eram duas consultas separadas.
    const severityByAsset = await tx
      .select({
        assetId: runs.assetId,
        severity: findings.severity,
        n: sql<number>`count(*)::int`,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .where(eq(runs.orgId, orgId))
      .groupBy(runs.assetId, findings.severity);

    let openFindings = 0;
    let critFindings = 0;
    const severityCounts = emptySeverityCounts();
    const severitiesByAsset = new Map<string, string[]>();
    for (const row of severityByAsset) {
      const n = Number(row.n);
      const severity = normalizeSeverity(row.severity);
      openFindings += n;
      if (severity === 'crit') critFindings += n;
      severityCounts[severity] += n;
      severityCounts.total += n;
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
        findingsCount: sql<number>`(select count(*)::int from findings f where f.run_id = ${runs.id})`,
        critCount: sql<number>`(select count(*)::int from findings f where f.run_id = ${runs.id} and lower(f.severity) in ('critical', 'crit'))`,
      })
      .from(runs)
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(eq(runs.orgId, orgId))
      .orderBy(desc(runs.startedAt), desc(runs.id))
      .limit(1);

    const lastRow = lastRows[0] ?? null;
    const lastRun: DashboardRun | null = lastRow
      ? {
          ...lastRow,
          findingsCount: Number(lastRow.findingsCount),
          critCount: Number(lastRow.critCount),
        }
      : null;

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
      severityCounts,
    };
  });

  // Uma ida a mais ao banco, mas a lista de varreduras vem da MESMA consulta da pagina
  // /runs: o painel nao pode ter uma segunda definicao de achado ou veredito.
  const recentRuns = await listRuns(orgId, { limit: 6 });

  return { ...base, recentRuns };
}
