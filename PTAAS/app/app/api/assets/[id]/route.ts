import { and, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets, runs } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { requireRequestAuth, UnauthorizedError } from '@/lib/auth';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { parseParams } from '@/lib/validate';

const paramsSchema = z.object({ id: z.string().uuid() });

/** Estados em que o run ainda justifica não deixar apagar o ativo. */
const LIVE_RUN_STATES = ['pending', 'running'];

class NotFound extends Error {}

/**
 * Apaga um ativo da organização. Autorizações, pedidos, runs e achados caem com
 * ele (ON DELETE CASCADE no schema); se houver varredura viva, 409 em vez de a
 * matar a meio. Não havia como remover um domínio acrescentado por engano.
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const params = await parseParams(context.params, paramsSchema);
  if (!params.ok) return params.response;
  const assetId = params.data.id;

  let userId: string;
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request);
    if (auth.via !== 'session') {
      return apiError('forbidden', 'Apagar um domínio exige sessão de usuário', 403);
    }
    userId = auth.userId;
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    throw err;
  }

  try {
    const result = await withTenant(orgId, async (tx) => {
      const [asset] = await tx
        .select({ id: assets.id, value: assets.value, kind: assets.kind })
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
        .for('update')
        .limit(1);
      if (!asset) throw new NotFound();

      const live = await tx
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.assetId, assetId), inArray(runs.state, LIVE_RUN_STATES)))
        .limit(1);
      if (live.length > 0) {
        return { blocked: true, value: asset.value };
      }

      await tx.delete(assets).where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)));
      await append(
        {
          orgId,
          actorId: userId,
          action: 'asset.deleted',
          payload: { assetId, value: asset.value, kind: asset.kind },
        },
        tx,
      );
      return { blocked: false, value: asset.value };
    });

    if (result.blocked) {
      return apiError(
        'conflict',
        'Há uma varredura a correr neste alvo. Espere terminar para o apagar.',
        409,
      );
    }
    return NextResponse.json(
      { ok: true, deleted: result.value },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof NotFound) return notFound('Asset not found');
    return internalError();
  }
}
