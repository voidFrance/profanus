import crypto from 'node:crypto';
import { asc, eq, sql } from 'drizzle-orm';
import type { DbTransaction } from '../db/client';

export const GENESIS_HASH = Buffer.alloc(32, 0);

export interface AuditAppendInput {
  orgId: string;
  actorId?: string | null | undefined;
  action: string;
  payload?: Record<string, unknown> | undefined;
}

export interface AuditAppendResult {
  id: string;
  prevHash: Buffer;
  hash: Buffer;
  createdAt: Date;
}

export interface AuditRecordForVerify {
  id: bigint | number | string;
  orgId: string;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  prevHash: Buffer;
  hash: Buffer;
}

export type AuditVerifyResult =
  | { ok: true; brokenAt: null }
  | { ok: false; brokenAt: string };

/**
 * Deterministic JSON serialization with recursively sorted object keys.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());

  switch (typeof value) {
    case 'boolean':
    case 'number':
    case 'string':
      return JSON.stringify(value);
    case 'bigint':
      return JSON.stringify(value.toString());
    case 'undefined':
    case 'function':
    case 'symbol':
      return 'null';
    case 'object': {
      if (Array.isArray(value)) {
        return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
      }
      const record = value as Record<string, unknown>;
      const keys = Object.keys(record).sort();
      const parts: string[] = [];
      for (const key of keys) {
        const prop = record[key];
        if (prop === undefined || typeof prop === 'function' || typeof prop === 'symbol') {
          continue;
        }
        parts.push(`${JSON.stringify(key)}:${canonicalJson(prop)}`);
      }
      return `{${parts.join(',')}}`;
    }
    default:
      return 'null';
  }
}

export function computeAuditHash(prevHash: Buffer, canonicalPayload: string): Buffer {
  return crypto
    .createHash('sha256')
    .update(prevHash)
    .update(canonicalPayload, 'utf8')
    .digest();
}

function buffersEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function toBuffer(val: unknown): Buffer {
  if (Buffer.isBuffer(val)) return val;
  if (val instanceof Uint8Array) return Buffer.from(val);
  if (typeof val === 'string') {
    if (val.startsWith('\\x')) {
      return Buffer.from(val.slice(2), 'hex');
    }
    return Buffer.from(val, 'hex');
  }
  throw new Error('Unexpected bytea value in audit_log');
}

function buildAuditEnvelope(input: {
  orgId: string;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
}): string {
  return canonicalJson({
    action: input.action,
    actorId: input.actorId,
    orgId: input.orgId,
    payload: input.payload,
  });
}

/**
 * Pure chain verification over ordered audit records (id ASC).
 */
export function verifyAuditRecords(records: AuditRecordForVerify[]): AuditVerifyResult {
  let expectedPrev: Buffer = GENESIS_HASH;

  for (const row of records) {
    if (!buffersEqual(row.prevHash, expectedPrev)) {
      return { ok: false, brokenAt: String(row.id) };
    }

    const canonical = buildAuditEnvelope({
      orgId: row.orgId,
      actorId: row.actorId ?? null,
      action: row.action,
      payload: row.payload ?? {},
    });
    const expectedHash = computeAuditHash(expectedPrev, canonical);

    if (!buffersEqual(row.hash, expectedHash)) {
      return { ok: false, brokenAt: String(row.id) };
    }

    expectedPrev = row.hash;
  }

  return { ok: true, brokenAt: null };
}

async function appendWithTx(
  tx: DbTransaction,
  input: AuditAppendInput,
): Promise<AuditAppendResult> {
  const { auditLog } = await import('../db/schema');

  // Serialize per-org chain appends even when the org has 0 existing rows,
  // and lock the latest audit row with SELECT ... FOR UPDATE.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${input.orgId}))`);
  const lastRes = await tx.execute(sql`
    SELECT hash
    FROM audit_log
    WHERE org_id = ${input.orgId}::uuid
    ORDER BY id DESC
    LIMIT 1
    FOR UPDATE
  `);

  const lastRow = lastRes.rows[0] as { hash?: unknown } | undefined;
  const prevHash = lastRow?.hash !== undefined ? toBuffer(lastRow.hash) : GENESIS_HASH;

  const actorId = input.actorId ?? null;
  const payload = input.payload ?? {};
  const canonical = buildAuditEnvelope({
    orgId: input.orgId,
    actorId,
    action: input.action,
    payload,
  });
  const hash = computeAuditHash(prevHash, canonical);

  const [inserted] = await tx
    .insert(auditLog)
    .values({
      orgId: input.orgId,
      actorId,
      action: input.action,
      payload,
      prevHash,
      hash,
    })
    .returning({
      id: auditLog.id,
      prevHash: auditLog.prevHash,
      hash: auditLog.hash,
      createdAt: auditLog.createdAt,
    });

  if (!inserted) {
    throw new Error('Failed to insert audit_log entry');
  }

  return {
    id: String(inserted.id),
    prevHash: inserted.prevHash,
    hash: inserted.hash,
    createdAt: inserted.createdAt,
  };
}

/**
 * Appends a tamper-evident hash-chained audit entry inside a tenant transaction
 * locking the org's previous row with SELECT ... FOR UPDATE.
 */
export async function append(
  input: AuditAppendInput,
  tx?: DbTransaction,
): Promise<AuditAppendResult> {
  if (tx) {
    return appendWithTx(tx, input);
  }
  const { withTenant } = await import('../db/client');
  return withTenant(input.orgId, (innerTx) => appendWithTx(innerTx, input));
}

/**
 * Verifies the hash chain integrity for an organization's audit_log.
 */
export async function verifyChain(orgId: string): Promise<AuditVerifyResult> {
  const { withTenant } = await import('../db/client');
  const { auditLog } = await import('../db/schema');

  const rows = await withTenant(orgId, async (tx) =>
    tx
      .select({
        id: auditLog.id,
        orgId: auditLog.orgId,
        actorId: auditLog.actorId,
        action: auditLog.action,
        payload: auditLog.payload,
        prevHash: auditLog.prevHash,
        hash: auditLog.hash,
      })
      .from(auditLog)
      .where(eq(auditLog.orgId, orgId))
      .orderBy(asc(auditLog.id)),
  );

  return verifyAuditRecords(rows);
}
