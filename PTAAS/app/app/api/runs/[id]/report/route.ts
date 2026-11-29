import { promises as fs } from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { withTenant } from '@/db/client';
import { runs } from '@/db/schema';
import { apiError, conflict, internalError, notFound, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPORT_FILE = 'report.md';
const MISSING_REPORT_MESSAGE = 'relatório ainda não gerado';

/**
 * Diretório de evidências do motor. Em produção vem de `PROFANUS_EVIDENCE_DIR`
 * (systemd EnvironmentFile); em dev cai para `<repo>/evidence`, ao lado de `app/`.
 */
function evidenceRoot(): string {
  const configured = process.env.PROFANUS_EVIDENCE_DIR?.trim();
  return path.resolve(
    configured && configured.length > 0 ? configured : path.join(process.cwd(), '..', 'evidence'),
  );
}

/** Junta segmentos e recusa qualquer resultado que saia da raiz (path traversal). */
function resolveInside(root: string, ...parts: string[]): string | null {
  const candidate = path.resolve(root, ...parts);
  const relative = path.relative(root, candidate);
  if (relative === '' || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return null;
  }
  return candidate;
}

/** `realpath` + confinamento: resolve symlinks e recusa alvos fora da raiz. */
async function realPathInside(root: string, candidate: string): Promise<string | null> {
  let real: string;
  try {
    real = await fs.realpath(candidate);
  } catch {
    return null;
  }
  const relative = path.relative(root, real);
  if (relative === '' || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    return null;
  }
  return real;
}

async function authenticate(request: Request): Promise<RequestAuth | Response> {
  try {
    return await requireRequestAuth(request, { scope: 'read' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
}

async function enforceRateLimit(request: Request, auth: RequestAuth): Promise<Response | null> {
  const limits = { userMax: 240, ipMax: 480, keyMax: 240, windowSec: 60 };
  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'runs:report', limits.keyMax, limits.windowSec)
      : await limitIpAndUser({
          scope: 'runs:report',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: limits.userMax,
          ipMax: limits.ipMax,
          windowSec: limits.windowSec,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);
  return null;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const { id } = await context.params;
  // Id inválido (inclui `../`, `%2e%2e%2f`, etc.) não chega ao sistema de ficheiros.
  if (!UUID_RE.test(id)) return notFound('Run not found');

  try {
    const limited = await enforceRateLimit(request, auth);
    if (limited) return limited;

    const [run] = await withTenant(auth.orgId, async (tx) =>
      tx
        .select({
          id: runs.id,
          startedAt: runs.startedAt,
          finishedAt: runs.finishedAt,
        })
        .from(runs)
        .where(and(eq(runs.id, id), eq(runs.orgId, auth.orgId)))
        .limit(1),
    );

    // RLS esconde runs de outra org: para quem pergunta, é "não existe".
    if (!run) return notFound('Run not found');

    const root = evidenceRoot();
    let rootReal: string;
    try {
      rootReal = await fs.realpath(root);
    } catch {
      return conflict(MISSING_REPORT_MESSAGE);
    }

    const runDir = resolveInside(rootReal, run.id);
    if (!runDir) return conflict(MISSING_REPORT_MESSAGE);

    const runDirReal = await realPathInside(rootReal, runDir);
    if (!runDirReal) return conflict(MISSING_REPORT_MESSAGE);

    const reportReal = await realPathInside(rootReal, path.join(runDirReal, REPORT_FILE));
    if (!reportReal) return conflict(MISSING_REPORT_MESSAGE);

    let markdown: string;
    try {
      const stat = await fs.stat(reportReal);
      if (!stat.isFile()) return conflict(MISSING_REPORT_MESSAGE);
      markdown = await fs.readFile(reportReal, 'utf-8');
    } catch {
      return conflict(MISSING_REPORT_MESSAGE);
    }

    const stamp = (run.finishedAt ?? run.startedAt).toISOString().slice(0, 10);
    const filename = `profanus-${run.id}-${stamp}.md`;

    return new NextResponse(markdown, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return internalError();
  }
}
