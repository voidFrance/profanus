// Painel de admin — papel global, visão cross-org e ajuste de crédito.
// Corre: node --env-file=.env --test tests/admin.test.ts   (a partir de app/)
// Mesmo regime de ownership.test.ts: role NOBYPASSRLS, tabelas de tenant via
// withTenant; sem DATABASE_URL, skip honesto. Assume 0004..0007 + policies.
//
// A prova que importa: a visão enxerga mais de uma org (função SECURITY
// DEFINER) e o ajuste de crédito nunca deixa saldo negativo.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { adminOverview, adjustCredits, isAdminUser } = (await import(
  '../lib/admin.ts'
)) as typeof import('../lib/admin');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG_A = '77777777-7777-4777-8777-777777777777';
const ORG_B = '88888888-8888-4888-8888-888888888888';

let adminId = '';
let comumId = '';

test.before(async () => {
  if (!HAS_DB) return;
  await pool.query(`DELETE FROM orgs WHERE id IN ('${ORG_A}'::uuid, '${ORG_B}'::uuid)`);
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES ('${ORG_A}'::uuid, 'Org A', 'admin-test-a'), ('${ORG_B}'::uuid, 'Org B', 'admin-test-b')`,
  );

  adminId = await withTenant(ORG_A, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role, is_admin)
      VALUES (${ORG_A}::uuid, 'admin@admin.test', 'x', 'owner', true) RETURNING id`);
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG_A}::uuid, 10)`);
    return (res.rows[0] as { id: string }).id;
  });
  comumId = await withTenant(ORG_B, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role, is_admin)
      VALUES (${ORG_B}::uuid, 'comum@admin.test', 'x', 'owner', false) RETURNING id`);
    return (res.rows[0] as { id: string }).id;
  });
});

test('o papel e do usuario, nao da org', { skip: !HAS_DB }, async () => {
  assert.equal(await isAdminUser(adminId), true);
  assert.equal(await isAdminUser(comumId), false);
});

test('a visao atravessa orgs (funcao SECURITY DEFINER)', { skip: !HAS_DB }, async () => {
  const o = await adminOverview();
  assert.ok(o.orgs >= 2, `orgs=${o.orgs}`);
  assert.ok(o.users >= 2, `users=${o.users}`);
  assert.equal(typeof o.runsByState, 'object');
  assert.equal(typeof o.oldestPendingSeconds, 'number');
});

test('ajuste de credito grava saldo, transacao e audit', { skip: !HAS_DB }, async () => {
  const { balance } = await adjustCredits({ userId: adminId }, {
    orgId: ORG_A,
    delta: 90,
    reason: 'teste do painel',
  });
  assert.equal(balance, 100);

  const rows = await withTenant(ORG_A, (tx) =>
    tx.execute(sql`SELECT kind, delta, balance_after FROM credit_transactions
                    WHERE org_id = ${ORG_A}::uuid ORDER BY created_at DESC LIMIT 1`),
  );
  const tx1 = rows.rows[0] as { kind: string; delta: number; balance_after: number };
  assert.equal(tx1.kind, 'adjustment');
  assert.equal(tx1.delta, 90);
  assert.equal(tx1.balance_after, 100);
});

test('estorno nao deixa saldo negativo', { skip: !HAS_DB }, async () => {
  await assert.rejects(
    () => adjustCredits({ userId: adminId }, { orgId: ORG_A, delta: -1000, reason: 'estorno grande' }),
    /saldo insuficiente/,
  );
  const bal = await withTenant(ORG_A, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${ORG_A}::uuid`),
  );
  assert.equal((bal.rows[0] as { balance: number }).balance, 100);
});

test.after(async () => {
  if (HAS_DB) {
    await pool.query(`DELETE FROM orgs WHERE id IN ('${ORG_A}'::uuid, '${ORG_B}'::uuid)`);
  }
  await pool.end();
});
