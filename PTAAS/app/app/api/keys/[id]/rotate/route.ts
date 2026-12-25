import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { apiKeys } from '@/db/schema';
import { apiError, forbidden, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { generateApiKey, getSessionFromRequest } from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { getClientIp, limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { parseParams } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const paramsSchema = z.object({ id: z.string().uuid() });

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return request.headers.get('authorization')
      ? forbidden('API keys can only be managed with a session')
      : unauthorized();
  }

  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  const parsedParams = await parseParams(context.params, paramsSchema);
  if (!parsedParams.ok) {
    return parsedParams.response;
  }

  const rl = await limitIpAndUser({
    scope: 'keys:rotate',
    ip: getClientIp(request),
    userId: session.userId,
    userMax: 10,
    ipMax: 30,
    windowSec: 3600,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const generated = generateApiKey();

  try {
    const rotated = await withTenant(session.orgId, async (tx) => {
      const [previous] = await tx
        .select({
          id: apiKeys.id,
          name: apiKeys.name,
          prefix: apiKeys.prefix,
          scopes: apiKeys.scopes,
          expiresAt: apiKeys.expiresAt,
        })
        .from(apiKeys)
        .where(
          and(
            eq(apiKeys.id, parsedParams.data.id),
            eq(apiKeys.orgId, session.orgId),
            isNull(apiKeys.revokedAt),
          ),
        )
        .for('update')
        .limit(1);

      if (!previous) return null;

      const [created] = await tx
        .insert(apiKeys)
        .values({
          orgId: session.orgId,
          userId: session.userId,
          name: previous.name,
          prefix: generated.prefix,
          keyHash: generated.hash,
          scopes: previous.scopes,
          expiresAt: previous.expiresAt,
          rotatedFrom: previous.id,
        })
        .returning({
          id: apiKeys.id,
          name: apiKeys.name,
          prefix: apiKeys.prefix,
          scopes: apiKeys.scopes,
          createdAt: apiKeys.createdAt,
          lastUsedAt: apiKeys.lastUsedAt,
          expiresAt: apiKeys.expiresAt,
          revokedAt: apiKeys.revokedAt,
        });

      if (!created) throw new Error('Failed to rotate API key');

      await tx
        .update(apiKeys)
        .set({ revokedAt: new Date(), replacedBy: created.id })
        .where(and(eq(apiKeys.id, previous.id), eq(apiKeys.orgId, session.orgId)));

      await append(
        {
          orgId: session.orgId,
          actorId: session.userId,
          action: 'apikey.rotate',
          payload: {
            previousKeyId: previous.id,
            previousPrefix: previous.prefix,
            apiKeyId: created.id,
            prefix: created.prefix,
          },
        },
        tx,
      );

      return created;
    });

    if (!rotated) {
      return notFound('API key not found');
    }

    return NextResponse.json(
      {
        apiKey: {
          id: rotated.id,
          name: rotated.name,
          prefix: rotated.prefix,
          scopes: rotated.scopes,
          createdAt: rotated.createdAt,
          lastUsedAt: rotated.lastUsedAt,
          expiresAt: rotated.expiresAt,
          revokedAt: rotated.revokedAt,
        },
        token: generated.token,
      },
      { status: 201, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
