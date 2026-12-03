import { promises as fs } from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { withTenant } from '@/db/client';
import { runs } from '@/db/schema';
import { apiError, conflict, internalError, notFound, unauthorized } from '@/lib/api-error';
import { evidenceRoot } from '@/lib/evidence-dir';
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
const MISSING_REPORT_MESSAGE = 'relatório ainda não gerado';

const FORMATS = {
  md: { file: 'report.md', contentType: 'text/markdown; charset=utf-8' },
  json: { file: 'report.json', contentType: 'application/json' },
  sarif: { file: 'report.sarif', contentType: 'application/sarif+json' },
} as const;
type ReportFormat = keyof typeof FORMATS;

function parseFormat(raw: string | null): ReportFormat | null {
  if (raw === null) return 'md';
  return Object.hasOwn(FORMATS, raw) ? (raw as ReportFormat) : null;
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

  const format = parseFormat(new URL(request.url).searchParams.get('format'));
  if (!format) return apiError('bad_request', 'format deve ser md, json ou sarif', 400);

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
          state: runs.state,
          startedAt: runs.startedAt,
          finishedAt: runs.finishedAt,
        })
        .from(runs)
        .where(and(eq(runs.id, id), eq(runs.orgId, auth.orgId)))
        .limit(1),
    );

    // RLS esconde runs de outra org: para quem pergunta, é "não existe".
    if (!run) return notFound('Run not found');

    if (run.state !== 'done') return conflict(MISSING_REPORT_MESSAGE);

    let rootReal: string;
    try {
      rootReal = await fs.realpath(evidenceRoot());
    } catch {
      return notFound(MISSING_REPORT_MESSAGE);
    }

    const runDir = resolveInside(rootReal, run.id);
    if (!runDir) return notFound(MISSING_REPORT_MESSAGE);

    const runDirReal = await realPathInside(rootReal, runDir);
    if (!runDirReal) return notFound(MISSING_REPORT_MESSAGE);

    const reportReal = await realPathInside(runDirReal, path.join(runDirReal, FORMATS[format].file));
    if (!reportReal) return notFound(MISSING_REPORT_MESSAGE);

    let content: string;
    try {
      const stat = await fs.stat(reportReal);
      if (!stat.isFile()) return notFound(MISSING_REPORT_MESSAGE);
      content = await fs.readFile(reportReal, 'utf-8');
    } catch {
      return notFound(MISSING_REPORT_MESSAGE);
    }

    const stamp = (run.finishedAt ?? run.startedAt).toISOString().slice(0, 10);
    const filename = `profanus-${run.id}-${stamp}.${format}`;

    return new NextResponse(content, {
      status: 200,
      headers: {
        ...NO_STORE,
        'Content-Type': FORMATS[format].contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return internalError();
  }
}
