import { NextResponse } from 'next/server';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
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
import { getRunDetail } from '@/lib/queries/runs';
import { isUuid } from '@/lib/queries/shared';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

async function enforceRateLimit(request: Request, auth: RequestAuth): Promise<Response | null> {
  const limits = { userMax: 240, ipMax: 480, keyMax: 240, windowSec: 60 };
  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'runs:detail', limits.keyMax, limits.windowSec)
      : await limitIpAndUser({
          scope: 'runs:detail',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: limits.userMax,
          ipMax: limits.ipMax,
          windowSec: limits.windowSec,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);
  return null;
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

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticate(request);
  if (auth instanceof Response) return auth;

  const limited = await enforceRateLimit(request, auth);
  if (limited) return limited;

  const { id } = await context.params;
  if (!isUuid(id)) return notFound('Run not found');

  try {
    const detail = await getRunDetail(auth.orgId, id);
    if (!detail) return notFound('Run not found');

    return NextResponse.json(
      {
        run: detail.run,
        asset: detail.asset,
        phases: detail.phases,
        findingsCount: detail.findingsCount,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
