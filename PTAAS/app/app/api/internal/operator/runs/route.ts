import { NextResponse } from 'next/server';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { apiError, internalError } from '@/lib/api-error';
import { AuthorizationGateError } from '@/lib/authorization';
import { claimNonce, markNonceStatus, readSignedBody } from '@/lib/hmac';
import { LIMITS } from '@/lib/limits';
import { FulfillError, fulfillRunRequest } from '@/lib/run-requests';
import { validationErrorResponse } from '@/lib/validate';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const bodySchema = z.object({
  orgId: z.string().uuid(),
  requestId: z.string().uuid(),
  operator: z.string().trim().min(1).max(64),
  mode: z.enum(['live', 'fixture']).default('live'),
});

/** Operador (HMAC, só loopback) aceita um pedido e cria o run: contrato A4. */
export async function POST(request: Request) {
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
  const { orgId: owner, requestId, operator, mode } = parsed.data;

  try {
    const outcome = await withTenant(owner, async (tx) => {
      const claim = await claimNonce(tx, signed.nonce, 'operator-runs', signed.rawBody);
      if (claim !== 'fresh') return { claim, result: null } as const;
      const result = await fulfillRunRequest(tx, owner, requestId, operator, mode);
      await markNonceStatus(tx, signed.nonce, 201);
      return { claim, result } as const;
    });

    if (outcome.claim === 'conflict') {
      return apiError('conflict', 'Nonce already used with a different body', 409, {
        code: 'nonce_conflict',
      });
    }
    if (outcome.result === null) {
      return NextResponse.json({ ok: true, idempotent: true }, { status: 200, headers: NO_STORE });
    }
    return NextResponse.json(
      { runId: outcome.result.runId, scopeSha256: outcome.result.scopeSha256 },
      { status: 201, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof FulfillError) {
      const status = err.code === 'fixture_disabled' ? 403 : err.code === 'request_not_found' ? 404 : 409;
      return apiError(status === 409 ? 'conflict' : status === 404 ? 'not_found' : 'forbidden', err.message, status, {
        ...err.detail,
        code: err.code,
      });
    }
    if (err instanceof AuthorizationGateError) {
      return apiError('conflict', err.message, 409, { ...err.detail, code: err.code });
    }
    return internalError();
  }
}
