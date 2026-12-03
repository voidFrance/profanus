import path from 'node:path';

/**
 * Single evidence root shared by app and worker. `PROFANUS_EVIDENCE_DIR` is required
 * in production (no fallback: a mismatch between app and worker means reports that
 * exist but are never found). In dev it defaults to `<repo>/PTAAS/ev/runs`; the app
 * runs from `PTAAS/app`, so that is `../ev/runs`.
 */
export function evidenceRoot(): string {
  const configured = process.env.PROFANUS_EVIDENCE_DIR?.trim();
  if (configured) return path.resolve(configured);
  if (process.env.NODE_ENV === 'production') {
    throw new Error('PROFANUS_EVIDENCE_DIR é obrigatório em produção (sem fallback)');
  }
  return path.resolve(process.cwd(), '..', 'ev', 'runs');
}
