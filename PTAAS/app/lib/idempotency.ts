/**
 * Idempotência de escritas por `Idempotency-Key`.
 *
 * - A chave é scoped à org + rota (duas orgs podem usar a mesma string).
 * - `pg_advisory_xact_lock` serializa pedidos concorrentes com a mesma chave.
 * - A resposta é guardada em `idempotency_keys` (TTL 24 h) e devolvida tal e qual no replay.
 * - Reutilizar a chave com um corpo diferente devolve conflito, nunca a resposta antiga.
 */
import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { withTenant, type DbTransaction } from '../db/client.ts';
import { idempotencyKeys } from '../db/schema.ts';

export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_TTL_SEC = 24 * 60 * 60;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]{8,255}$/;

export class InvalidIdempotencyKeyError extends Error {
  constructor() {
    super('Invalid Idempotency-Key');
    this.name = 'InvalidIdempotencyKeyError';
  }
}

export class IdempotencyConflictError extends Error {
  constructor() {
    super('Idempotency-Key reused with a different request');
    this.name = 'IdempotencyConflictError';
  }
}

/** Lê e valida o header. `null` = ausente; `InvalidIdempotencyKeyError` = 400. */
export function idempotencyKeyFrom(req: Request): string | null {
  const raw = req.headers.get(IDEMPOTENCY_HEADER);
  if (raw === null) return null;
  const key = raw.trim();
  if (!IDEMPOTENCY_KEY_RE.test(key)) {
    throw new InvalidIdempotencyKeyError();
  }
  return key;
}

/** Hash estável do corpo já validado (para detectar reutilização com payload diferente). */
export function requestHashOf(value: unknown): string {
  return crypto.createHash('sha256').update(JSON.stringify(value) ?? '').digest('hex');
}

export interface IdempotentRunInput<T> {
  orgId: string;
  route: string;
  key: string | null;
  requestHash?: string | undefined;
  ttlSec?: number | undefined;
  run: (tx: DbTransaction) => Promise<T>;
}

export interface IdempotentRunResult<T> {
  replayed: boolean;
  value: T;
}

export async function withIdempotency<T>(
  input: IdempotentRunInput<T>,
): Promise<IdempotentRunResult<T>> {
  return withTenant(input.orgId, async (tx) => {
    if (!input.key) {
      return { replayed: false, value: await input.run(tx) };
    }

    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtext(${`${input.orgId}:${input.route}:${input.key}`}))`,
    );

    const existing = await tx
      .select({
        requestHash: idempotencyKeys.requestHash,
        response: idempotencyKeys.response,
        expiresAt: idempotencyKeys.expiresAt,
      })
      .from(idempotencyKeys)
      .where(
        and(
          eq(idempotencyKeys.orgId, input.orgId),
          eq(idempotencyKeys.route, input.route),
          eq(idempotencyKeys.key, input.key),
        ),
      )
      .limit(1);

    const now = new Date();
    const row = existing[0];

    if (row && row.expiresAt.getTime() > now.getTime()) {
      if (
        input.requestHash !== undefined &&
        row.requestHash !== null &&
        row.requestHash !== input.requestHash
      ) {
        throw new IdempotencyConflictError();
      }
      return { replayed: true, value: row.response as T };
    }

    if (row) {
      await tx
        .delete(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.orgId, input.orgId),
            eq(idempotencyKeys.route, input.route),
            eq(idempotencyKeys.key, input.key),
          ),
        );
    }

    const value = await input.run(tx);
    const ttlSec = input.ttlSec ?? IDEMPOTENCY_TTL_SEC;

    await tx.insert(idempotencyKeys).values({
      orgId: input.orgId,
      route: input.route,
      key: input.key,
      requestHash: input.requestHash ?? null,
      status: 200,
      response: value as unknown,
      expiresAt: new Date(now.getTime() + ttlSec * 1000),
    });

    return { replayed: false, value };
  });
}
