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
import { getFindingDetail } from '@/lib/queries/findings';
import { isUuid } from '@/lib/queries/shared';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

async function enforceRateLimit(request: Request, auth: RequestAuth): Promise<Response | null> {
  const limits = { userMax: 240, ipMax: 480, keyMax: 240, windowSec: 60 };
  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'findings:detail', limits.keyMax, limits.windowSec)
      : await limitIpAndUser({
          scope: 'findings:detail',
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
  // UUID inválido nunca chega à BD; para quem pergunta, é o mesmo que não existir.
  if (!isUuid(id)) return notFound('Finding not found');

  try {
    const detail = await getFindingDetail(auth.orgId, id);
    // RLS esconde achados de outra org: 404, não 403.
    if (!detail) return notFound('Finding not found');

    return NextResponse.json(
      {
        finding: detail.finding,
        asset: detail.asset,
        run: detail.run,
        evidence: detail.evidence,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
