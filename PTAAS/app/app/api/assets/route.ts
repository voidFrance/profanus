import crypto from 'node:crypto';
import net from 'node:net';
import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets } from '@/db/schema';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';
import { LIMITS } from '@/lib/limits';
import {
  IdempotencyConflictError,
  InvalidIdempotencyKeyError,
  idempotencyKeyFrom,
  requestHashOf,
  withIdempotency,
} from '@/lib/idempotency';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const DOMAIN_TLD_RE = /^(?:[a-z]{2,63}|xn--[a-z0-9]{1,59})$/;

function normalizeDomain(raw: string): string {
  return raw.trim().toLowerCase().replace(/\.$/, '');
}

function isValidDomain(raw: string): boolean {
  const val = normalizeDomain(raw);
  if (!val || val.length > 253) return false;
  if (net.isIP(val) !== 0) return false;
  const labels = val.split('.');
  if (labels.length < 2) return false;
  for (const label of labels) {
    if (!DOMAIN_LABEL_RE.test(label)) return false;
  }
  const tld = labels[labels.length - 1];
  return Boolean(tld && DOMAIN_TLD_RE.test(tld));
}

function isValidIpAsset(raw: string): boolean {
  const val = raw.trim();
  if (net.isIP(val) === 0) return false;
  if (val === '0.0.0.0' || val === '::') return false;
  return true;
}

const createAssetSchema = z
  .object({
    kind: z.enum(['domain', 'ip']),
    value: z.string().trim().min(1).max(253),
  })
  .superRefine((data, ctx) => {
    if (data.kind === 'domain' && !isValidDomain(data.value)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Invalid domain format',
      });
    }
    if (data.kind === 'ip' && !isValidIpAsset(data.value)) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Invalid IP address format',
      });
    }
  });

const ASSET_COLUMNS = {
  id: assets.id,
  orgId: assets.orgId,
  kind: assets.kind,
  value: assets.value,
  verifyToken: assets.verifyToken,
  verifiedAt: assets.verifiedAt,
  createdAt: assets.createdAt,
};

/**
 * Limite por rota + identidade: chave de API quando a chamada é autenticada por chave,
 * senão utilizador + IP. A chave tem o seu próprio balde (uma chave não gasta a quota
 * de outra, nem a da conta em sessão).
 */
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

  try {
    const limited = await enforceRateLimit(request, auth, 'assets:list', {
      userMax: 240,
      ipMax: 480,
      keyMax: 240,
      windowSec: 60,
    });
    if (limited) return limited;

    const rows = await withTenant(auth.orgId, async (tx) =>
      tx
        .select(ASSET_COLUMNS)
        .from(assets)
        .where(eq(assets.orgId, auth.orgId))
        .orderBy(desc(assets.createdAt)),
    );

    return NextResponse.json({ assets: rows }, { status: 200, headers: NO_STORE });
  } catch {
    return internalError();
  }
}

export async function POST(request: Request) {
  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const auth = await authenticate(request, 'write');
  if (auth instanceof Response) return auth;

  const limited = await enforceRateLimit(request, auth, 'assets:create', {
    userMax: 20,
    ipMax: 60,
    keyMax: 20,
    windowSec: 3600,
  });
  if (limited) return limited;

  const parsed = await parseBodyLimited(request, createAssetSchema, LIMITS.assets);
  if (!parsed.ok) return parsed.response;

  let idempotencyKey: string | null;
  try {
    idempotencyKey = idempotencyKeyFrom(request);
  } catch (err) {
    if (err instanceof InvalidIdempotencyKeyError) {
      return apiError('bad_request', err.message, 400);
    }
    throw err;
  }

  const kind = parsed.data.kind;
  const normalizedValue =
    kind === 'domain' ? normalizeDomain(parsed.data.value) : parsed.data.value.trim();
  const verifyToken = crypto.randomBytes(32).toString('hex');
  const { orgId, actorId } = auth;

  try {
    const result = await withIdempotency({
      orgId,
      route: 'assets.create',
      key: idempotencyKey,
      requestHash: requestHashOf(parsed.data),
      run: async (tx) => {
        const [asset] = await tx
          .insert(assets)
          .values({ orgId, kind, value: normalizedValue, verifyToken })
          .returning(ASSET_COLUMNS);

        if (!asset) throw new Error('Failed to create asset');

        await append(
          {
            orgId,
            actorId,
            action: 'asset.create',
            payload: { assetId: asset.id, kind: asset.kind, value: asset.value },
          },
          tx,
        );

        return asset;
      },
    });

    return NextResponse.json(
      { asset: result.value },
      { status: result.replayed ? 200 : 201, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof IdempotencyConflictError) {
      return apiError('idempotency_conflict', err.message, 409);
    }
    return internalError();
  }
}
