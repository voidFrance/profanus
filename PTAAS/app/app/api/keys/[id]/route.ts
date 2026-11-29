import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { apiKeys } from '@/db/schema';
import { apiError, forbidden, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { getSessionFromRequest } from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { parseParams } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const paramsSchema = z.object({ id: z.string().uuid() });

export async function DELETE(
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

  try {
    const revoked = await withTenant(session.orgId, async (tx) => {
      const [row] = await tx
        .update(apiKeys)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(apiKeys.id, parsedParams.data.id),
            eq(apiKeys.orgId, session.orgId),
            isNull(apiKeys.revokedAt),
          ),
        )
        .returning({ id: apiKeys.id, name: apiKeys.name, prefix: apiKeys.prefix });

      if (!row) return null;

      await append(
        {
          orgId: session.orgId,
          actorId: session.userId,
          action: 'apikey.revoke',
          payload: { apiKeyId: row.id, name: row.name, prefix: row.prefix },
        },
        tx,
      );

      return row;
    });

    if (!revoked) {
      return notFound('API key not found');
    }

    return NextResponse.json(
      { revoked: true, apiKey: revoked },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
