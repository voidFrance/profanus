import { NextResponse } from 'next/server';
import { z } from 'zod';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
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
import { parseQuery } from '@/lib/validate';
import {
  InvalidFindingsCursorError,
  listFindings,
} from '@/lib/queries/findings';
import { normalizeSeverity } from '@/lib/queries/shared';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const findingsQuerySchema = z.object({
  severity: z
    .enum(['crit', 'critical', 'high', 'med', 'medium', 'low', 'info'])
    .optional(),
  assetId: z.string().uuid().optional(),
  runId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(512).optional(),
});

async function enforceRateLimit(
  request: Request,
  auth: RequestAuth,
  scope: string,
  limits: { userMax: number; ipMax: number; keyMax: number; windowSec: number },
): Promise<Response | null> {
  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, scope, limits.keyMax, limits.windowSec)
      : await limitIpAndUser({
          scope,
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: limits.userMax,
          ipMax: limits.ipMax,
          windowSec: limits.windowSec,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);
  return null;
}

async function authenticate(
  request: Request,
  scope: 'read' | 'write',
): Promise<RequestAuth | Response> {
  try {
    return await requireRequestAuth(request, { scope });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
}

export async function GET(request: Request) {
  const auth = await authenticate(request, 'read');
  if (auth instanceof Response) return auth;

  const limited = await enforceRateLimit(request, auth, 'findings:list', {
    userMax: 240,
    ipMax: 480,
    keyMax: 240,
    windowSec: 60,
  });
  if (limited) return limited;

  const parsed = parseQuery(request, findingsQuerySchema);
  if (!parsed.ok) return parsed.response;

  const { severity, assetId, runId, limit, cursor } = parsed.data;

  try {
    const page = await listFindings(auth.orgId, {
      severity: severity ? normalizeSeverity(severity) : undefined,
      assetId,
      runId,
      limit,
      cursor,
    });

    return NextResponse.json(
      { findings: page.findings, nextCursor: page.nextCursor },
      { status: 200, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof InvalidFindingsCursorError) {
      return apiError('bad_request', 'Invalid cursor', 400);
    }
    return internalError();
  }
}
