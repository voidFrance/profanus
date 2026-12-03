import { and, asc, desc, eq } from 'drizzle-orm';
import { db, withTenant } from '@/db/client';
import { assets, deliveries, findings, orgs, reports, runs } from '@/db/schema';
import { countSeverities, riskScore, type ReportSeverityCounts } from '@/lib/report';
import { findingSeverityRank } from './findings';
import { isUuid, normalizeRunState, normalizeSeverity, type FindingSeverity, type RunState } from './shared';

/**
 * Leituras do portal do cliente (`/p/<token>`). O token já foi validado: daqui para a
 * frente tudo corre em withTenant(orgId), e só aparecem runs com relatório selado.
 */

export interface PortalRunRef {
  runId: string;
  assetValue: string;
  reportCreatedAt: Date;
}

export interface PortalFinding {
  id: string;
  severity: FindingSeverity;
  title: string;
  cwe: string[];
  endpoint: string;
}

export interface PortalView {
  orgName: string;
  runs: PortalRunRef[];
  selected: {
    runId: string;
    state: RunState;
    plan: string | null;
    asset: { kind: string; value: string };
    startedAt: Date;
    finishedAt: Date | null;
    report: { sha256: string; createdAt: Date; bytes: number };
    counts: ReportSeverityCounts;
    score: number;
    findings: PortalFinding[];
    lastSent: Date | null;
    lastAttempt: { state: 'sent' | 'failed'; at: Date } | null;
  } | null;
}

/** `orgs` é global (sem RLS): a revogação lê-se antes de abrir o tenant. */
export async function getPortalRevokedBefore(orgId: string): Promise<Date | null> {
  if (!isUuid(orgId)) return null;
  const [row] = await db
    .select({ revokedBefore: orgs.portalRevokedBefore })
    .from(orgs)
    .where(eq(orgs.id, orgId))
    .limit(1);
  return row?.revokedBefore ?? null;
}

export async function getPortalView(orgId: string, requestedRunId: string | null): Promise<PortalView | null> {
  const [org] = await db.select({ name: orgs.name }).from(orgs).where(eq(orgs.id, orgId)).limit(1);
  if (!org) return null;

  return withTenant(orgId, async (tx) => {
    const runRefs = await tx
      .select({ runId: reports.runId, assetValue: assets.value, reportCreatedAt: reports.createdAt })
      .from(reports)
      .innerJoin(runs, eq(reports.runId, runs.id))
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .where(eq(reports.orgId, orgId))
      .orderBy(desc(reports.createdAt))
      .limit(50);

    const chosen =
      (requestedRunId && runRefs.find((ref) => ref.runId === requestedRunId)) || runRefs[0] || null;
    if (!chosen) return { orgName: org.name, runs: [], selected: null };

    const [row] = await tx
      .select({
        state: runs.state,
        plan: runs.plan,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
        assetKind: assets.kind,
        assetValue: assets.value,
        sha256: reports.sha256,
        bytes: reports.bytes,
        reportCreatedAt: reports.createdAt,
      })
      .from(runs)
      .innerJoin(assets, eq(runs.assetId, assets.id))
      .innerJoin(reports, eq(reports.runId, runs.id))
      .where(and(eq(runs.id, chosen.runId), eq(runs.orgId, orgId)))
      .limit(1);
    if (!row) return { orgName: org.name, runs: runRefs, selected: null };

    const findingRows = await tx
      .select({
        id: findings.id,
        severity: findings.severity,
        title: findings.title,
        cwe: findings.cwe,
        endpoint: findings.endpoint,
      })
      .from(findings)
      .where(and(eq(findings.orgId, orgId), eq(findings.runId, chosen.runId)))
      .orderBy(asc(findingSeverityRank), asc(findings.title))
      .limit(500);

    const portalFindings: PortalFinding[] = findingRows.map((f) => ({
      ...f,
      severity: normalizeSeverity(f.severity),
    }));
    const counts = countSeverities(portalFindings);

    const deliveryRows = await tx
      .select({ state: deliveries.state, sentAt: deliveries.sentAt })
      .from(deliveries)
      .where(and(eq(deliveries.orgId, orgId), eq(deliveries.runId, chosen.runId)))
      .orderBy(desc(deliveries.sentAt))
      .limit(20);
    const lastSent = deliveryRows.find((d) => d.state === 'sent')?.sentAt ?? null;
    const latest = deliveryRows[0];

    return {
      orgName: org.name,
      runs: runRefs,
      selected: {
        runId: chosen.runId,
        state: normalizeRunState(row.state),
        plan: row.plan,
        asset: { kind: row.assetKind, value: row.assetValue },
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        report: { sha256: row.sha256, createdAt: row.reportCreatedAt, bytes: row.bytes },
        counts,
        score: riskScore(counts),
        findings: portalFindings,
        lastSent,
        lastAttempt: latest ? { state: latest.state, at: latest.sentAt } : null,
      },
    };
  });
}

/** O `.md` selado de um run da org (null se não houver relatório). */
export async function getPortalReport(
  orgId: string,
  runId: string,
): Promise<{ markdown: string; createdAt: Date } | null> {
  if (!isUuid(runId)) return null;
  const [row] = await withTenant(orgId, (tx) =>
    tx
      .select({ markdown: reports.markdown, createdAt: reports.createdAt })
      .from(reports)
      .where(and(eq(reports.orgId, orgId), eq(reports.runId, runId)))
      .limit(1),
  );
  return row ?? null;
}
