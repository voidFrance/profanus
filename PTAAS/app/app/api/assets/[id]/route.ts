import { and, eq, inArray, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets, authorizations, runRequests, runs, users } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import { CsrfError, requireCsrf } from '@/lib/csrf';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';
import { parseParams } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const DELETE_ALLOWED_ROLES = new Set(['owner', 'admin']);

const assetParamsSchema = z.object({
  id: z.string().uuid(),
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

class AssetDeleteBlockedError extends Error {
  constructor(
    readonly code: 'conflict',
    message: string,
  ) {
    super(message);
  }
}

class InsufficientRoleError extends Error {
  constructor() {
    super('Insufficient role to delete asset');
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  let auth: RequestAuth;
  try {
    auth = await requireRequestAuth(request, { scope: 'write' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) {
      return apiError('forbidden', 'Insufficient permissions', 403);
    }
    throw err;
  }

  // Sessões por cookie sempre passam pela proteção CSRF explícita (Origin / Sec-Fetch-Site / double-submit).
  if (auth.via === 'session') {
    try {
      requireCsrf(request);
    } catch (err) {
      if (err instanceof CsrfError) {
        return apiError('forbidden', 'Invalid CSRF token', 403);
      }
      throw err;
    }
  }

  const limited = await enforceRateLimit(request, auth, 'assets:delete', {
    userMax: 20,
    ipMax: 40,
    keyMax: 20,
    windowSec: 3600,
  });
  if (limited) return limited;

  const parsed = await parseParams(context.params, assetParamsSchema);
  if (!parsed.ok) return parsed.response;

  const { id } = parsed.data;
  const { orgId, actorId } = auth;

  try {
    const deleted = await withTenant(orgId, async (tx) => {
      // RBAC estrito: somente owner/admin podem remover alvos da organização.
      if (actorId) {
        const [actor] = await tx
          .select({ role: users.role })
          .from(users)
          .where(and(eq(users.id, actorId), eq(users.orgId, orgId)))
          .limit(1);
        if (!actor || !DELETE_ALLOWED_ROLES.has(actor.role)) {
          throw new InsufficientRoleError();
        }
      } else if (auth.via === 'session') {
        throw new InsufficientRoleError();
      }

      // Trava a linha do ativo contra corrida (TOCTOU) com criação de runs/autorizações/pedidos.
      const locked = await tx.execute<{ id: string; kind: string; value: string }>(
        // drizzle sql template usa bind params ($1, $2) — seguro contra SQLi.
        sql`SELECT id, kind, value FROM assets WHERE id = ${id}::uuid AND org_id = ${orgId}::uuid FOR UPDATE`,
      );
      const existing = locked.rows[0];
      if (!existing) return null;

      // Preservação legal e de auditoria: nunca apaga alvos com varreduras, evidências,
      // reservas de crédito ou termos de autorização assinados.
      const [runCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(runs)
        .where(and(eq(runs.orgId, orgId), eq(runs.assetId, id)));
      if ((runCount?.count ?? 0) > 0) {
        throw new AssetDeleteBlockedError(
          'conflict',
          'Este alvo possui varreduras registradas e não pode ser removido para preservar o histórico, as evidências e a cobrança.',
        );
      }

      const [authCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(authorizations)
        .where(and(eq(authorizations.orgId, orgId), eq(authorizations.assetId, id)));
      if ((authCount?.count ?? 0) > 0) {
        throw new AssetDeleteBlockedError(
          'conflict',
          'Este alvo possui termo de autorização assinado e não pode ser removido para preservar o comprovante legal.',
        );
      }

      const [reqCount] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(runRequests)
        .where(
          and(
            eq(runRequests.orgId, orgId),
            eq(runRequests.assetId, id),
            inArray(runRequests.state, ['requested', 'accepted', 'fulfilled']),
          ),
        );
      if ((reqCount?.count ?? 0) > 0) {
        throw new AssetDeleteBlockedError(
          'conflict',
          'Este alvo possui solicitações de varredura vinculadas e não pode ser removido.',
        );
      }

      const [removed] = await tx
        .delete(assets)
        .where(and(eq(assets.id, id), eq(assets.orgId, orgId)))
        .returning({ id: assets.id, kind: assets.kind, value: assets.value });

      if (!removed) return null;

      await append(
        {
          orgId,
          actorId,
          action: 'asset.delete',
          payload: { assetId: removed.id, kind: removed.kind, value: removed.value },
        },
        tx,
      );

      return removed;
    });

    if (!deleted) return notFound('Asset not found');

    return NextResponse.json({ ok: true, id: deleted.id }, { status: 200, headers: NO_STORE });
  } catch (err) {
    if (err instanceof InsufficientRoleError) {
      return apiError('forbidden', 'Somente administradores podem remover alvos.', 403);
    }
    if (err instanceof AssetDeleteBlockedError) {
      return apiError(err.code, err.message, 409);
    }
    return internalError();
  }
}
