import { readLivePhases, type LivePhase, type LiveStep } from '@/lib/live-progress';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { withTenant } from '@/db/client';
import { assets, coverage, deliveries, findings, phases, runs } from '@/db/schema';
import { issuePortalToken, PORTAL_TOKEN_TTL_SEC } from '@/lib/portal-token';
import { findingSeverityRank } from './findings';
import { addSeverityCount, emptySeverityCounts, type SeverityCounts } from '@/lib/verdict';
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
  /** Achados por severidade, contados na tabela findings. */
  sev: SeverityCounts;
  /** Etapas que pularam trabalho sem testar nada: cobertura parcial. */
  coverageGaps: number;
  /** Perfil de acesso do motor: black | grey | white. */
  mode: string | null;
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
  /** Ferramenta a correr agora, quando a etapa ainda nao fechou. */
  step?: string | null | undefined;
  /** Detalhe do passo atual (ex: alvo, contagem ou parametro em teste). */
  stepDetail?: string | null | undefined;
  /** Histórico de passos reportados pelo motor durante a etapa. */
  steps?: LiveStep[] | undefined;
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

export interface RunDetail {
  run: {
    id: string;
    assetId: string;
    state: RunState;
    profile: 'quick' | 'standard' | 'deep';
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
  hasDelivery: boolean;
}

export interface RunReportLinks {
  downloadUrl: string | null;
  portalPath: string | null;
}

/**
 * Links de laudo na página `/runs/:id`: só aparecem quando o run está `done`.
 * O link partilhável do portal (`/p/<token>`) só é emitido quando existe entrega
 * registrada para o run.
 */
export function runReportLinks(input: {
  runId: string;
  orgId: string;
  state: RunState;
  hasDelivery: boolean;
  portalSecret?: string | undefined;
}): RunReportLinks {
  if (input.state !== 'done') {
    return { downloadUrl: null, portalPath: null };
  }
  const downloadUrl = `/api/runs/${input.runId}/report`;
  if (!input.hasDelivery) {
    return { downloadUrl, portalPath: null };
  }
  try {
    const { token } = issuePortalToken(input.orgId, {
      secret: input.portalSecret,
      ttlSec: PORTAL_TOKEN_TTL_SEC,
    });
    return {
      downloadUrl,
      portalPath: `/p/${token}?run=${encodeURIComponent(input.runId)}`,
    };
  } catch {
    return { downloadUrl, portalPath: null };
  }
}

const RUN_LIMIT = 100;

function countsFor(
  rows: Array<{ runId: string; rank: number; count: number }>,
): Map<string, { total: number; sev: SeverityCounts }> {
  const map = new Map<string, { total: number; sev: SeverityCounts }>();
  for (const row of rows) {
    const count = Number(row.count);
    const current = map.get(row.runId) ?? { total: 0, sev: emptySeverityCounts() };
    current.total += count;
    addSeverityCount(current.sev, severityFromRank(Number(row.rank)), count);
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
        profile: runs.profile,
        startedAt: runs.startedAt,
        finishedAt: runs.finishedAt,
        counters: runs.counters,
        mode: runs.mode,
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

    const gapRows = ids.length
      ? await tx
          .select({ runId: coverage.runId, count: sql<number>`count(*)::int` })
          .from(coverage)
          .where(and(inArray(coverage.runId, ids), eq(coverage.tested, 0), sql`${coverage.skipped} > 0`))
          .groupBy(coverage.runId)
      : [];
    const gapMap = new Map(gapRows.map((row) => [row.runId, Number(row.count)]));

    return rows.map((row) => {
      const count = countMap.get(row.id) ?? { total: 0, sev: emptySeverityCounts() };
      return {
        id: row.id,
        assetId: row.assetId,
        assetValue: row.assetValue,
        state: normalizeRunState(row.state),
        startedAt: row.startedAt,
        finishedAt: row.finishedAt,
        counters: row.counters,
        findingsCount: count.total,
        sev: count.sev,
        coverageGaps: gapMap.get(row.id) ?? 0,
        mode: row.mode,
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
        profile: runs.profile,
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

    const livePhases = await readLivePhases(runId);

    const [deliveryRow] = await tx
      .select({ id: deliveries.id })
      .from(deliveries)
      .where(and(eq(deliveries.orgId, orgId), eq(deliveries.runId, runId)))
      .limit(1);

    let findingsCount = 0;
    let critCount = 0;
    for (const count of countRows) {
      const value = Number(count.count);
      findingsCount += value;
      if (severityFromRank(Number(count.rank)) === 'crit') critCount += value;
    }

    return {
      run: {
        id: row.id,
        assetId: row.assetId,
        state: normalizeRunState(row.state),
        profile:
          row.profile === 'quick' || row.profile === 'deep' ? row.profile : 'standard',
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
      phases: mergeLivePhases(phaseRows.map((phase) => ({
        id: phase.id,
        name: phase.name,
        ordinal: phase.ordinal,
        state: normalizeRunState(phase.state),
        startedAt: phase.startedAt,
        finishedAt: phase.finishedAt,
        counters: phase.counters,
      })), livePhases),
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
      hasDelivery: deliveryRow !== undefined,
    };
  });
}

/**
 * Funde as fases gravadas na BD com o progresso ao vivo do motor.
 *
 * A BD só ganha linhas de fase quando o worker fecha o run; enquanto o motor varre, a
 * única prova do que está a acontecer está nos ficheiros `.live.json`. A BD manda sempre
 * que a fase já tenha fechado (done/error) — o vivo nunca reescreve um veredicto.
 */
function mergeLivePhases(db: RunPhaseItem[], live: LivePhase[]): RunPhaseItem[] {
  if (live.length === 0) return db;
  const porNome = new Map(db.map((fase) => [fase.name, fase]));

  for (const [indice, fase] of live.entries()) {
    const gravada = porNome.get(fase.name);
    const steps = fase.steps.length > 0 ? fase.steps : undefined;
    if (gravada && (gravada.state === 'done' || gravada.state === 'error')) {
      if (steps) {
        porNome.set(fase.name, { ...gravada, steps });
      }
      continue;
    }

    const isFinished = fase.state === 'done' || fase.state === 'error';
    const lastStep = fase.steps.length > 0 ? fase.steps[fase.steps.length - 1] : undefined;
    const stepDetail = lastStep?.detail ? String(lastStep.detail) : null;
    const counters: Record<string, number> = { ...(gravada?.counters ?? {}) };
    const secondsKey = `${fase.name}.seconds`;
    if (fase.seconds > 0 && counters[secondsKey] === undefined) {
      counters[secondsKey] = fase.seconds;
    }

    const fundida: RunPhaseItem = {
      id: gravada?.id ?? `live-${fase.name}`,
      name: fase.name,
      ordinal: gravada?.ordinal ?? indice,
      state: fase.state,
      startedAt: gravada?.startedAt ?? fase.startedAt,
      finishedAt: isFinished ? (gravada?.finishedAt ?? fase.finishedAt) : null,
      counters,
      step: fase.state === 'running' ? fase.step : null,
      stepDetail: fase.state === 'running' ? stepDetail : null,
      steps,
    };
    porNome.set(fase.name, fundida);
  }

  return [...porNome.values()].sort((a, b) => a.ordinal - b.ordinal);
}
