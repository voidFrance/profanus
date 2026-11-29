import { and, desc, eq, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, findings, runs } from '@/db/schema';
import type { AssetLastRun, AssetRow, Severity } from './labels';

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

const pad = (n: number): string => String(n).padStart(2, '0');

function formatDateTime(date: Date): string {
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

/**
 * Alvos da org com o último run de cada um e a severidade máxima observada
 * em todos os runs do alvo. Tudo sob RLS (`app.org_id`).
 */
export async function loadAssets(orgId: string): Promise<AssetRow[]> {
  return withTenant(orgId, async (tx) => {
    const assetRows = await tx
      .select({
        id: assets.id,
        kind: assets.kind,
        value: assets.value,
        verifyToken: assets.verifyToken,
        verifiedAt: assets.verifiedAt,
        createdAt: assets.createdAt,
      })
      .from(assets)
      .where(eq(assets.orgId, orgId))
      .orderBy(desc(assets.createdAt));

    const latestRuns = await tx
      .select({
        assetId: runs.assetId,
        id: runs.id,
        state: runs.state,
        startedAt: runs.startedAt,
      })
      .from(runs)
      .where(
        and(
          eq(runs.orgId, orgId),
          sql`${runs.startedAt} = (
            select max(r2.started_at)
            from runs r2
            where r2.asset_id = ${runs.assetId} and r2.org_id = ${orgId}
          )`,
        ),
      );

    const severityRows = await tx
      .select({
        assetId: runs.assetId,
        severity: findings.severity,
      })
      .from(findings)
      .innerJoin(runs, eq(findings.runId, runs.id))
      .where(eq(runs.orgId, orgId))
      .groupBy(runs.assetId, findings.severity);

    const runByAsset = new Map<string, AssetLastRun>();
    for (const run of latestRuns) {
      const existing = runByAsset.get(run.assetId);
      if (!existing || run.startedAt.getTime() > Date.parse(existing.startedAtIso)) {
        runByAsset.set(run.assetId, {
          id: run.id,
          state: run.state,
          startedAtIso: run.startedAt.toISOString(),
          startedAtLabel: formatDateTime(run.startedAt),
        });
      }
    }

    const severitiesByAsset = new Map<string, string[]>();
    for (const row of severityRows) {
      const bucket = severitiesByAsset.get(row.assetId) ?? [];
      bucket.push(row.severity);
      severitiesByAsset.set(row.assetId, bucket);
    }

    return assetRows.map((asset) => ({
      id: asset.id,
      kind: asset.kind,
      value: asset.value,
      verifyToken: asset.verifyToken,
      verifiedAtIso: asset.verifiedAt ? asset.verifiedAt.toISOString() : null,
      verifiedAtLabel: asset.verifiedAt ? formatDateTime(asset.verifiedAt) : null,
      createdAtIso: asset.createdAt.toISOString(),
      lastRun: runByAsset.get(asset.id) ?? null,
      maxSeverity: maxSeverity(severitiesByAsset.get(asset.id) ?? []),
    }));
  });
}
