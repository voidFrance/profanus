// POST /api/admin/credits: Idempotency-Key obrigatória, replay sem nova linha, 409 em corpo diferente,
// audit por ajuste, e creditsSettled24h vindo das reservas liquidadas (credit_close_run grava delta 0).
// Corre: node --env-file=.env --test tests/credits-admin.test.ts   (a partir de app/)
// Sem DATABASE_URL, skip honesto. Assume 0004..0008 + 0017 + policies.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { adminOverview } = (await import('../lib/admin.ts')) as typeof import('../lib/admin');
const { createSession, SESSION_COOKIE_NAME } = (await import(
  '../lib/auth.ts'
)) as typeof import('../lib/auth');
const { POST: creditsPost } = (await import(
  '../app/api/admin/credits/route.ts'
)) as typeof import('../app/api/admin/credits/route');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'abababab-abab-4bab-8bab-abababababab';
const CSRF = 'csrf-credits-admin-test-token';

let adminId = '';
let cookie = '';

test.before(async () => {
  if (!HAS_DB) return;
  await pool.query(`DELETE FROM orgs WHERE id = '${ORG}'::uuid`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Credits', 'credits-admin-test')`);
  adminId = await withTenant(ORG, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role, is_admin)
      VALUES (${ORG}::uuid, 'admin@credits.test', 'x', 'owner', true) RETURNING id`);
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG}::uuid, 0)`);
    return (res.rows[0] as { id: string }).id;
  });
  cookie = `${SESSION_COOKIE_NAME}=${(await createSession(adminId)).token}`;
});

test.after(async () => {
  if (HAS_DB) await pool.query(`DELETE FROM orgs WHERE id = '${ORG}'::uuid`);
  await pool.end();
});

function post(body: unknown, key?: string): Request {
  return new Request('https://app.profanus.test/api/admin/credits', {
    method: 'POST',
    headers: {
      cookie: `${cookie}; __Host-csrf=${CSRF}`,
      'x-csrf-token': CSRF,
      'content-type': 'application/json',
      ...(key ? { 'idempotency-key': key } : {}),
    },
    body: JSON.stringify(body),
  });
}

async function counts(): Promise<{ ledger: number; audit: number; balance: number }> {
  const ledger = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT count(*)::int AS n FROM credit_transactions
                   WHERE org_id = ${ORG}::uuid AND kind = 'adjustment'`),
  );
  const audit = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT count(*)::int AS n FROM audit_log
                   WHERE org_id = ${ORG}::uuid AND payload->>'idempotencyKey' IS NOT NULL`),
  );
  const wallet = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${ORG}::uuid`),
  );
  return {
    ledger: (ledger.rows[0] as { n: number }).n,
    audit: (audit.rows[0] as { n: number }).n,
    balance: (wallet.rows[0] as { balance: number }).balance,
  };
}

test('sem Idempotency-Key responde 400 e nao grava', { skip: !HAS_DB }, async () => {
  const before = await counts();
  const res = await creditsPost(post({ orgId: ORG, delta: 5, reason: 'sem chave' }));
  assert.equal(res.status, 400);
  assert.deepEqual(await counts(), before);
});

test('mesma chave e mesmo corpo: uma linha de ledger e uma de audit', { skip: !HAS_DB }, async () => {
  const before = await counts();
  const body = { orgId: ORG, delta: 40, reason: 'compra operada' };
  const first = await creditsPost(post(body, 'chave-replay-0001'));
  assert.equal(first.status, 201);
  const firstBody = (await first.json()) as { balance: number };
  const second = await creditsPost(post(body, 'chave-replay-0001'));
  assert.equal(second.status, 201);
  assert.deepEqual(await second.json(), firstBody);
  const after = await counts();
  assert.equal(after.ledger, before.ledger + 1);
  assert.equal(after.audit, before.audit + 1);
  assert.equal(after.balance, before.balance + 40);
});

test('mesma chave e corpo diferente: 409 e nada novo', { skip: !HAS_DB }, async () => {
  assert.equal((await creditsPost(post({ orgId: ORG, delta: 7, reason: 'original' }, 'chave-conflito-01'))).status, 201);
  const before = await counts();
  for (const other of [
    { orgId: ORG, delta: 8, reason: 'original' },
    { orgId: ORG, delta: 7, reason: 'outro motivo' },
  ]) {
    const res = await creditsPost(post(other, 'chave-conflito-01'));
    assert.equal(res.status, 409);
  }
  assert.deepEqual(await counts(), before);
});

test('creditsSettled24h soma reservas liquidadas, nao o ledger de settlement', { skip: !HAS_DB }, async () => {
  const base = (await adminOverview()).creditsSettled24h;
  await withTenant(ORG, async (tx) => {
    const asset = await tx.execute(sql`
      INSERT INTO assets (org_id, kind, value, verify_token)
      VALUES (${ORG}::uuid, 'domain', 'settled.credits.test', 't') RETURNING id`);
    const run = await tx.execute(sql`
      INSERT INTO runs (org_id, asset_id, state, profile)
      VALUES (${ORG}::uuid, ${(asset.rows[0] as { id: string }).id}::uuid, 'done', 'quick') RETURNING id`);
    await tx.execute(sql`
      INSERT INTO credit_reservations (org_id, run_id, amount, state, settled_at)
      VALUES (${ORG}::uuid, ${(run.rows[0] as { id: string }).id}::uuid, 12, 'settled', now())`);
  });
  assert.equal((await adminOverview()).creditsSettled24h, base + 12);
});
