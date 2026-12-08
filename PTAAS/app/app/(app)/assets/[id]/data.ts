import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, findings, runs } from '@/db/schema';
import {
  isUuid,
  normalizeRunState,
  type RunState,
} from '@/lib/queries/shared';

export interface AssetRunItem {
  id: string;
  state: RunState;
  startedAt: Date;
  finishedAt: Date | null;
  findingsCount: number;
  critCount: number;
}

export type OwnershipStatus = 'verified' | 'expired' | 'pending';

/** Distingue posse vigente de prova vencida (TTL de 7 dias) ou ainda pendente. */
export function ownershipStatusOf(
  asset: { verifiedAt: Date | null; verificationExpiresAt: Date | null },
  now: number = Date.now(),
): OwnershipStatus {
  if (asset.verifiedAt === null) return 'pending';
  if (asset.verificationExpiresAt === null || asset.verificationExpiresAt.getTime() <= now) {
    return 'expired';
  }
  return 'verified';
}

export interface AssetDetail {
  asset: {
    id: string;
    kind: string;
    value: string;
    verifyToken: string;
    verifiedAt: Date | null;
    verificationExpiresAt: Date | null;
    createdAt: Date;
  };
  runs: AssetRunItem[];
  findingsCount: number;
  critCount: number;
}

const SEVERITY_RANK: Record<string, number> = {
  crit: 0,
  critical: 0,
  high: 1,
  med: 2,
  medium: 2,
  low: 3,
  info: 3,
};

/** Alvo + histórico de varreduras, sob RLS (`app.org_id`). */
export async function getAssetDetail(
  orgId: string,
  assetId: string,
): Promise<AssetDetail | null> {
  if (!isUuid(assetId)) return null;

  return withTenant(orgId, async (tx) => {
    const [asset] = await tx
      .select({
        id: assets.id,
        kind: assets.kind,
        value: assets.value,
        verifyToken: assets.verifyToken,
        verifiedAt: assets.verifiedAt,
        verificationExpiresAt: assets.verificationExpiresAt,
        createdAt: assets.createdAt,
      })
      .from(assets)
      .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
      .limit(1);

    if (!asset) return null;

    const runRows = await tx
      .select({
        id: runs.id,
        state: runs.state,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
      })
      .from(runs)
      .where(and(eq(runs.orgId, orgId), eq(runs.assetId, assetId)))
      .orderBy(desc(runs.startedAt), desc(runs.id))
      .limit(50);

    const runIds = runRows.map((row) => row.id);
    const countRows = runIds.length
      ? await tx
          .select({
            runId: findings.runId,
            severity: findings.severity,
            n: sql<number>`count(*)::int`,
          })
          .from(findings)
          .where(and(eq(findings.orgId, orgId), inArray(findings.runId, runIds)))
          .groupBy(findings.runId, findings.severity)
      : [];

    const byRun = new Map<string, { total: number; crit: number }>();
    let total = 0;
    let crit = 0;
    for (const row of countRows) {
      const n = Number(row.n);
      const rank = SEVERITY_RANK[row.severity.trim().toLowerCase()] ?? 3;
      const bucket = byRun.get(row.runId) ?? { total: 0, crit: 0 };
      bucket.total += n;
      if (rank === 0) bucket.crit += n;
      byRun.set(row.runId, bucket);
      total += n;
      if (rank === 0) crit += n;
    }

    return {
      asset,
      runs: runRows.map((row) => {
        const bucket = byRun.get(row.id) ?? { total: 0, crit: 0 };
        return {
          ...row,
          state: normalizeRunState(row.state),
          findingsCount: bucket.total,
          critCount: bucket.crit,
        };
      }),
      findingsCount: total,
      critCount: crit,
    };
  });
}
