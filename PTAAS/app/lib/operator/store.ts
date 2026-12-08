/**
 * Implementação Postgres do store de entrega (`POST /api/internal/deliver`).
 * Lookup por id passa por withOperatorLookup (só SELECT em assets/runs); o resto
 * corre em withTenant(orgId), com RLS por org_id.
 */
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { and, asc, eq } from 'drizzle-orm';
import { withOperatorLookup, withTenant } from '../../db/client.ts';
import { assets, coverage, deliveries, findings, orgs, reports, runs, users } from '../../db/schema.ts';
import { append } from '../audit.ts';
import { evidenceRoot } from '../evidence-dir.ts';
import { normalizeSeverity } from '../queries/shared.ts';
import { renderReportBody, sealReport, type ReportSource } from '../report.ts';
import type { DeliverRun, DeliverStore, DeliveryRecord, StoredReport } from './deliver.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ENGINE_REPORT_FILE = 'report.md';
const MAX_ENGINE_REPORT_BYTES = 8 * 1024 * 1024;

function inside(root: string, candidate: string): boolean {
  const rel = path.relative(root, candidate);
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
}

/** `report.md` do motor, se existir dentro da raiz de evidência (realpath, sem symlink para fora). */
export async function readEngineReport(runId: string): Promise<string | null> {
  if (!UUID_RE.test(runId)) return null;
  try {
    const root = await fs.realpath(evidenceRoot());
    const real = await fs.realpath(path.join(root, runId, ENGINE_REPORT_FILE));
    if (!inside(root, real)) return null;
    const stat = await fs.stat(real);
    if (!stat.isFile() || stat.size > MAX_ENGINE_REPORT_BYTES) return null;
    const text = await fs.readFile(real, 'utf8');
    return text.trim().length > 0 ? text : null;
  } catch {
    return null;
  }
}

const reportColumns = {
  id: reports.id,
  sha256: reports.sha256,
  markdown: reports.markdown,
  createdAt: reports.createdAt,
};

export const dbDeliverStore: DeliverStore = {
  async findRun(runId: string): Promise<DeliverRun | null> {
    const [row] = await withOperatorLookup((tx) =>
      tx
        .select({ id: runs.id, orgId: runs.orgId, state: runs.state, assetValue: assets.value })
        .from(runs)
        .innerJoin(assets, eq(runs.assetId, assets.id))
        .where(eq(runs.id, runId))
        .limit(1),
    );
    return row ?? null;
  },

  async findExistingDelivery(orgId: string, runId: string): Promise<DeliveryRecord | null> {
    const [row] = await withTenant(orgId, (tx) =>
      tx
        .select({
          id: deliveries.id,
          state: deliveries.state,
          email: deliveries.email,
          sentAt: deliveries.sentAt,
          error: deliveries.error,
        })
        .from(deliveries)
        .where(and(eq(deliveries.orgId, orgId), eq(deliveries.runId, runId)))
        .limit(1),
    );
    return row ?? null;
  },

  async getOrCreateReport(run: DeliverRun): Promise<StoredReport> {
    const engineMarkdown = await readEngineReport(run.id);

    return withTenant(run.orgId, async (tx) => {
      const [existing] = await tx
        .select(reportColumns)
        .from(reports)
        .where(and(eq(reports.orgId, run.orgId), eq(reports.runId, run.id)))
        .limit(1);
      if (existing) return { ...existing, reused: true };

      let body = engineMarkdown;
      if (!body) {
        const [meta] = await tx
          .select({
            orgName: orgs.name,
            assetKind: assets.kind,
            assetValue: assets.value,
            state: runs.state,
            plan: runs.plan,
            startedAt: runs.startedAt,
            finishedAt: runs.finishedAt,
          })
          .from(runs)
          .innerJoin(assets, eq(runs.assetId, assets.id))
          .innerJoin(orgs, eq(runs.orgId, orgs.id))
          .where(and(eq(runs.id, run.id), eq(runs.orgId, run.orgId)))
          .limit(1);
        if (!meta) throw new Error('Run desapareceu durante a entrega');

        const findingRows = await tx
          .select({
            severity: findings.severity,
            title: findings.title,
            cwe: findings.cwe,
            endpoint: findings.endpoint,
            confidence: findings.confidence,
            remediation: findings.remediation,
          })
          .from(findings)
          .where(and(eq(findings.orgId, run.orgId), eq(findings.runId, run.id)))
          .orderBy(asc(findings.title));

        const coverageRows = await tx
          .select({ stage: coverage.stage, tested: coverage.tested, skipped: coverage.skipped, note: coverage.note })
          .from(coverage)
          .where(eq(coverage.runId, run.id))
          .orderBy(asc(coverage.stage));

        const source: ReportSource = {
          runId: run.id,
          orgName: meta.orgName,
          asset: { kind: meta.assetKind, value: meta.assetValue },
          state: meta.state,
          plan: meta.plan,
          startedAt: meta.startedAt,
          finishedAt: meta.finishedAt,
          findings: findingRows.map((f) => ({ ...f, severity: normalizeSeverity(f.severity) })),
          coverage: coverageRows,
        };
        body = renderReportBody(source);
      }

      const sealed = sealReport(body, { runId: run.id, generatedAt: new Date() });
      const [inserted] = await tx
        .insert(reports)
        .values({ orgId: run.orgId, runId: run.id, sha256: sealed.sha256, markdown: sealed.markdown, bytes: sealed.bytes })
        .onConflictDoNothing({ target: reports.runId })
        .returning(reportColumns);
      if (inserted) {
        await append(
          {
            orgId: run.orgId,
            actorId: null,
            action: 'report.seal',
            payload: { runId: run.id, reportId: inserted.id, sha256: inserted.sha256, bytes: sealed.bytes },
          },
          tx,
        );
        return { ...inserted, reused: false };
      }

      // Corrida com outra entrega do mesmo run: fica o selo que ganhou.
      const [winner] = await tx
        .select(reportColumns)
        .from(reports)
        .where(and(eq(reports.orgId, run.orgId), eq(reports.runId, run.id)))
        .limit(1);
      if (!winner) throw new Error('Relatório não ficou gravado');
      return { ...winner, reused: true };
    });
  },

  async defaultRecipient(orgId: string): Promise<string | null> {
    const [row] = await withTenant(orgId, (tx) =>
      tx
        .select({ email: users.email })
        .from(users)
        .where(and(eq(users.orgId, orgId), eq(users.role, 'owner')))
        .orderBy(asc(users.createdAt))
        .limit(1),
    );
    return row?.email ?? null;
  },

  async recordDelivery(input): Promise<DeliveryRecord> {
    return withTenant(input.orgId, async (tx) => {
      const [row] = await tx
        .insert(deliveries)
        .values({
          orgId: input.orgId,
          runId: input.runId,
          reportId: input.reportId,
          email: input.email,
          sentAt: input.sentAt,
          state: input.state,
          error: input.error,
          providerId: input.providerId,
        })
        .returning({
          id: deliveries.id,
          state: deliveries.state,
          email: deliveries.email,
          sentAt: deliveries.sentAt,
          error: deliveries.error,
        });
      if (!row) throw new Error('Failed to record delivery');

      // Sem token nem link no audit: só o que prova a entrega.
      await append(
        {
          orgId: input.orgId,
          actorId: null,
          action: 'report.deliver',
          payload: {
            runId: input.runId,
            deliveryId: row.id,
            sha256: input.sha256,
            state: input.state,
            email: input.email,
          },
        },
        tx,
      );
      return row;
    });
  },
};