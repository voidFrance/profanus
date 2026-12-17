import { pool } from '@/db/client';
import { listRuns } from '@/lib/queries/runs';
import { verdictOf, type SeverityCounts, type Verdict } from '@/lib/verdict';

/**
 * Varreduras que a landing mostra. Saem da MESMA consulta da lista de runs
 * (listRuns), para o site nao ter uma segunda definicao de achado ou veredito.
 *
 * A vitrine e uma org por slug: nada de varrer todas as orgs, entao o que um
 * cliente ve no site nao depende de quem mais esta usando o produto.
 */
export const SHOWCASE_ORG_SLUGS = ['demo-runs'] as const;

export interface ShowcaseRun {
  id: string;
  target: string;
  verdict: Verdict;
  sev: SeverityCounts;
  startedAt: Date;
  finishedAt: Date | null;
  durationMs: number | null;
}

export async function loadShowcaseRuns(limit = 5): Promise<ShowcaseRun[]> {
  const org = await pool.query<{ id: string }>(
    'select id from orgs where slug = any($1::text[]) order by created_at limit 1',
    [SHOWCASE_ORG_SLUGS],
  );
  const orgId = org.rows[0]?.id;
  if (!orgId) return [];

  const runs = await listRuns(orgId, { limit });
  const done = runs.filter((run) => run.state === 'done');

  return done.map((run) => ({
    id: run.id,
    target: run.assetValue,
    verdict: verdictOf({ state: run.state, sev: run.sev, coverageGaps: run.coverageGaps }),
    sev: run.sev,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    durationMs: run.finishedAt ? run.finishedAt.getTime() - run.startedAt.getTime() : null,
  }));
}
