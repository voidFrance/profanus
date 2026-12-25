import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { append } from '@/lib/audit';
import { apiError, internalError } from '@/lib/api-error';
import { claimNonce, markNonceStatus, readSignedBody } from '@/lib/hmac';
import { LIMITS } from '@/lib/limits';
import { validationErrorResponse } from '@/lib/validate';

const bodySchema = z.object({
  orgId: z.string().uuid(),
  operator: z.string().trim().min(1).max(64),
});

/** Cancela um run ainda pending: estorna a reserva (live) na mesma transação. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) {
    return apiError('not_found', 'Run não encontrado', 404);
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
  const { orgId, operator } = parsed.data;

  try {
    const outcome = await withTenant(orgId, async (tx) => {
      const claim = await claimNonce(tx, signed.nonce, 'operator-cancel', signed.rawBody);
      if (claim !== 'fresh') return claim;
      const locked = await tx.execute(
        sql`SELECT state, mode FROM runs WHERE id = ${id}::uuid AND org_id = ${orgId}::uuid FOR UPDATE`,
      );
      const row = locked.rows[0] as { state: string; mode: string } | undefined;
      if (!row) return 'not_found' as const;
      if (row.state !== 'pending') return 'run_state' as const;
      await tx.execute(
        sql`UPDATE runs SET state = 'cancelled', finished_at = now() WHERE id = ${id}::uuid AND org_id = ${orgId}::uuid`,
      );
      let refunded = 0;
      if (row.mode !== 'fixture') {
        const closed = await tx.execute(
          sql`SELECT credit_close_run(${id}::uuid, 'error', ${orgId}::uuid) AS amount`,
        );
        refunded = Number((closed.rows[0] as { amount: number } | undefined)?.amount ?? 0);
      }
      await append(
        { orgId, actorId: null, action: 'run.cancel', payload: { runId: id, operator } },
        tx,
      );
      if (refunded > 0) {
        await append(
          { orgId, actorId: null, action: 'credit.refund', payload: { runId: id, amount: refunded, operator } },
          tx,
        );
      }
      await markNonceStatus(tx, signed.nonce, 200);
      return 'cancelled' as const;
    });

    switch (outcome) {
      case 'conflict':
        return apiError('conflict', 'Nonce already used with a different body', 409, { code: 'nonce_conflict' });
      case 'idempotent':
        return NextResponse.json({ ok: true, idempotent: true }, { status: 200 });
      case 'not_found':
        return apiError('not_found', 'Run não encontrado', 404);
      case 'run_state':
        return apiError('conflict', 'Só runs pending podem ser cancelados', 409, { code: 'run_state' });
      default:
        return NextResponse.json({ ok: true, state: 'cancelled' }, { status: 200 });
    }
  } catch {
    return internalError();
  }
}
