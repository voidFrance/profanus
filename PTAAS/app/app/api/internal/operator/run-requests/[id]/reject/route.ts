import { NextResponse } from 'next/server';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { runRequests } from '@/db/schema';
import { append } from '@/lib/audit';
import { apiError, internalError } from '@/lib/api-error';
import { claimNonce, markNonceStatus, readSignedBody } from '@/lib/hmac';
import { LIMITS } from '@/lib/limits';
import { validationErrorResponse } from '@/lib/validate';

const bodySchema = z.object({
  orgId: z.string().uuid(),
  operator: z.string().trim().min(1).max(64),
  reason: z.string().trim().min(1).max(1000),
});

/** Operador recusa um pedido aberto (requested|accepted); a razão fica no pedido. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError('not_found', 'Pedido não encontrado', 404);
  }
  const signed = await readSignedBody(request, LIMITS.default);
  if (!signed.ok) return signed.response;

  let json: unknown;
  try {
    json = JSON.parse(signed.rawBody);
  } catch {
    return validationErrorResponse([{ field: 'body', message: 'Invalid JSON' }], 400);
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return validationErrorResponse(
      parsed.error.issues.map((i) => ({ field: i.path.join('.') || 'body', message: i.message })),
      400,
    );
  }
  const { orgId, operator, reason } = parsed.data;

  try {
    const outcome = await withTenant(orgId, async (tx) => {
      const claim = await claimNonce(tx, signed.nonce, 'operator-reject', signed.rawBody);
      if (claim !== 'fresh') return claim;
      const locked = await tx.execute(
        sql`SELECT state FROM run_requests WHERE id = ${id}::uuid AND org_id = ${orgId}::uuid FOR UPDATE`,
      );
      const row = locked.rows[0] as { state: string } | undefined;
      if (!row) return 'not_found' as const;
      if (row.state !== 'requested' && row.state !== 'accepted') return 'request_state' as const;
      const now = new Date();
      await tx
        .update(runRequests)
        .set({ state: 'rejected', decidedBy: operator, decidedAt: now, decisionReason: reason, updatedAt: now })
        .where(eq(runRequests.id, id));
      await append(
        { orgId, actorId: null, action: 'run_request.reject', payload: { requestId: id, operator } },
        tx,
      );
      await markNonceStatus(tx, signed.nonce, 200);
      return 'rejected' as const;
    });

    switch (outcome) {
      case 'conflict':
        return apiError('conflict', 'Nonce already used with a different body', 409, { code: 'nonce_conflict' });
      case 'idempotent':
        return NextResponse.json({ ok: true, idempotent: true }, { status: 200 });
      case 'not_found':
        return apiError('not_found', 'Pedido não encontrado', 404);
      case 'request_state':
        return apiError('conflict', 'Pedido já decidido', 409, { code: 'request_state' });
      default:
        return NextResponse.json({ ok: true, state: 'rejected' }, { status: 200 });
    }
  } catch {
    return internalError();
  }
}
