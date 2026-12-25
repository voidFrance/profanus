import { desc } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { apiKeys } from '@/db/schema';
import { apiError, forbidden, internalError, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import {
  ForbiddenError,
  generateApiKey,
  getSessionFromRequest,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { LIMITS } from '@/lib/limits';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const createKeySchema = z.object({
  name: z.string().trim().min(1).max(64),
  scopes: z.array(z.enum(['read', 'write'])).min(1).max(2).default(['read', 'write']),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

function shapeKey(row: {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  revokedAt: Date | null;
}) {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    scopes: row.scopes,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
    revokedAt: row.revokedAt,
  };
}

export async function GET(request: Request) {
  let auth: RequestAuth;
  try {
    auth = await requireRequestAuth(request, { scope: 'read' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'keys:list', 120, 60)
      : await limitIpAndUser({
          scope: 'keys:list',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 120,
          ipMax: 240,
          windowSec: 60,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  try {
    const rows = await withTenant(auth.orgId, async (tx) =>
      tx
        .select({
          id: apiKeys.id,
          name: apiKeys.name,
          prefix: apiKeys.prefix,
          scopes: apiKeys.scopes,
          createdAt: apiKeys.createdAt,
          lastUsedAt: apiKeys.lastUsedAt,
          expiresAt: apiKeys.expiresAt,
          revokedAt: apiKeys.revokedAt,
        })
        .from(apiKeys)
        .orderBy(desc(apiKeys.createdAt)),
    );

    return NextResponse.json({ apiKeys: rows.map(shapeKey) }, { status: 200, headers: NO_STORE });
  } catch {
    return internalError();
  }
}

export async function POST(request: Request) {
  let userId: string;
  let orgId: string;
  try {
    const session = await getSessionFromRequest(request);
    if (!session) {
      return request.headers.get('authorization')
        ? forbidden('API keys can only be managed with a session')
        : unauthorized();
    }
    userId = session.userId;
    orgId = session.orgId;
  } catch {
    return internalError();
  }

  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  const rl = await limitIpAndUser({
    scope: 'keys:create',
    ip: getClientIp(request),
    userId,
    userMax: 10,
    ipMax: 30,
    windowSec: 3600,
  });
  if (!rl.ok) {
    return rateLimitExceededResponse(rl.resetAt);
  }

  const parsed = await parseBodyLimited(request, createKeySchema, LIMITS.auth);
  if (!parsed.ok) {
    return parsed.response;
  }

  const now = new Date();
  const generated = generateApiKey();
  const expiresAt = parsed.data.expiresInDays
    ? new Date(now.getTime() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  try {
    const created = await withTenant(orgId, async (tx) => {
      const [row] = await tx
        .insert(apiKeys)
        .values({
          orgId,
          userId,
          name: parsed.data.name,
          prefix: generated.prefix,
          keyHash: generated.hash,
          scopes: parsed.data.scopes,
          expiresAt,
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

      if (!row) throw new Error('Failed to create API key');

      await append(
        {
          orgId,
          actorId: userId,
          action: 'apikey.create',
          payload: {
            apiKeyId: row.id,
            name: row.name,
            prefix: row.prefix,
            scopes: row.scopes,
            expiresAt: row.expiresAt,
          },
        },
        tx,
      );

      return row;
    });

    return NextResponse.json(
      { apiKey: shapeKey(created), token: generated.token },
      { status: 201, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
