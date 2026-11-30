// Ronda 04 — prova do isolamento multi-tenant (RLS) com Postgres real.
// Corre: DATABASE_URL=postgres://pf_app:app@127.0.0.1:5433/profanus node --test tests/rls.test.ts
// Sem DATABASE_URL os testes fazem skip (não fingem).
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

const HAS_DB = !!process.env.DATABASE_URL;
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

/**
 * W09: o Postgres ignora FORCE ROW LEVEL SECURITY para superusers e roles com
 * BYPASSRLS. O .env de dev usa o role `rls`, que é superuser; provar isolamento
 * com ele seria falso-verde. Nesse caso os testes abaixo fazem skip com a razão
 * impressa (o R04 provou isto com `pf_app` NOSUPERUSER NOBYPASSRLS).
 */
let rlsSkip: boolean | string = !HAS_DB ? 'DATABASE_URL não definido' : false;
if (HAS_DB) {
  try {
    const who = await pool.query<{ role: string; bypass: boolean }>(
      'SELECT current_user AS role, COALESCE(rolsuper OR rolbypassrls, false) AS bypass FROM pg_roles WHERE rolname = current_user',
    );
    const row = who.rows[0];
    if (row?.bypass) {
      rlsSkip = `role ${row.role} é superuser/BYPASSRLS: o Postgres ignora FORCE RLS neste role; isolar exige pf_app NOSUPERUSER NOBYPASSRLS`;
    }
  } catch (err) {
    rlsSkip = `não foi possível verificar o role: ${(err as Error).message}`;
  }
}

// Fixtures: orgs 1111/2222 são globais (sem RLS), por isso entram pelo pool com
// ON CONFLICT. Os dados de tenant entram por withTenant, como a app faz. O
// DELETE de assets cascata para runs, findings e coverage, o seed é repetível.
test('SEED fixtures idempotentes', { skip: rlsSkip }, async () => {
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES ($1, 'Fixture RLS A', 'fixture-rls-a'), ($2, 'Fixture RLS B', 'fixture-rls-b') ON CONFLICT (id) DO NOTHING`,
    [A, B],
  );
  await withTenant(A, (tx) => tx.execute(sql`DELETE FROM assets`));
  await withTenant(B, (tx) => tx.execute(sql`DELETE FROM assets`));

  const assetA = await withTenant(A, async (tx) => {
    const r = await tx.execute(sql`INSERT INTO assets (org_id, kind, value, verify_token) VALUES (${A}, 'domain', 'a.example', 't') RETURNING id`);
    return (r.rows[0] as { id: string }).id;
  });
  // Id fixo: os testes de UPDATE/DELETE cross-tenant apontam para ele.
  await withTenant(B, (tx) => tx.execute(sql`INSERT INTO assets (id, org_id, kind, value, verify_token) VALUES ('b0000000-0000-0000-0000-00000000000b', ${B}, 'domain', 'b.example', 't')`));
  const assetB = 'b0000000-0000-0000-0000-00000000000b';

  const runA = await withTenant(A, async (tx) => {
    const r = await tx.execute(sql`INSERT INTO runs (org_id, asset_id, state, profile) VALUES (${A}, ${assetA}, 'done', 'quick') RETURNING id`);
    return (r.rows[0] as { id: string }).id;
  });
  const runB = await withTenant(B, async (tx) => {
    const r = await tx.execute(sql`INSERT INTO runs (org_id, asset_id, state, profile) VALUES (${B}, ${assetB}, 'done', 'quick') RETURNING id`);
    return (r.rows[0] as { id: string }).id;
  });

  await withTenant(A, (tx) => tx.execute(sql`INSERT INTO findings (run_id, org_id, severity, endpoint, confidence, title, evidence_path) VALUES (${runA}, ${A}, 'high', '/a', 'proved', 'A-finding', 'ev/a')`));
  await withTenant(B, (tx) => tx.execute(sql`INSERT INTO findings (run_id, org_id, severity, endpoint, confidence, title, evidence_path) VALUES (${runB}, ${B}, 'high', '/b', 'proved', 'B-finding', 'ev/b')`));
  await withTenant(A, (tx) => tx.execute(sql`INSERT INTO coverage (run_id, stage, tested) VALUES (${runA}, 'e1', 1)`));
});

test('org A só vê os seus assets', { skip: rlsSkip }, async () => {
  const rows = await withTenant(A, (tx) => tx.execute(sql`SELECT value FROM assets ORDER BY value`));
  assert.deepEqual(rows.rows.map((r: any) => r.value), ['a.example']);
});

test('INSERT com org_id de outra org é rejeitado (WITH CHECK)', { skip: rlsSkip }, async () => {
  await assert.rejects(
    () => withTenant(A, (tx) =>
      tx.execute(sql`INSERT INTO assets (org_id, kind, value, verify_token) VALUES (${B}, 'domain', 'x.example', 't')`)),
    (err: any) => /row-level security/i.test(String(err?.cause?.message ?? err?.message)),
  );
});

test('UPDATE/DELETE de linha de outra org não afeta nada', { skip: rlsSkip }, async () => {
  const upd = await withTenant(A, (tx) =>
    tx.execute(sql`UPDATE assets SET value = 'pwn' WHERE id = ${'b0000000-0000-0000-0000-00000000000b'}`));
  const del = await withTenant(A, (tx) =>
    tx.execute(sql`DELETE FROM assets WHERE id = ${'b0000000-0000-0000-0000-00000000000b'}`));
  assert.equal(upd.rowCount, 0);
  assert.equal(del.rowCount, 0);
});

test('coverage isola-se pelo run (tabela sem org_id)', { skip: rlsSkip }, async () => {
  const rows = await withTenant(A, (tx) => tx.execute(sql`SELECT tested FROM coverage`));
  assert.deepEqual(rows.rows.map((r: any) => r.tested), [1]);
});

test('JOIN entre tabelas de tenant não vaza', { skip: rlsSkip }, async () => {
  const rows = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT f.title FROM findings f JOIN runs r ON r.id = f.run_id`));
  assert.deepEqual(rows.rows.map((r: any) => r.title), ['A-finding']);
});

test('fora de withTenant não há org: zero linhas, sem erro', { skip: rlsSkip }, async () => {
  const rows = await pool.query('SELECT count(*)::int AS n FROM assets');
  assert.equal(rows.rows[0].n, 0);
});

test('20 transações intercaladas em 2 orgs não se contaminam (pooling)', { skip: rlsSkip }, async () => {
  const jobs: Promise<string[]>[] = [];
  for (let i = 0; i < 10; i++) {
    jobs.push(withTenant(A, async (tx) => {
      await tx.execute(sql`SELECT pg_sleep(0.02)`);
      const r = await tx.execute(sql`SELECT value FROM assets`);
      return r.rows.map((x: any) => x.value);
    }));
    jobs.push(withTenant(B, async (tx) => {
      await tx.execute(sql`SELECT pg_sleep(0.02)`);
      const r = await tx.execute(sql`SELECT value FROM assets`);
      return r.rows.map((x: any) => x.value);
    }));
  }
  const out = await Promise.all(jobs);
  for (let i = 0; i < out.length; i++) {
    const expect = i % 2 === 0 ? ['a.example'] : ['b.example'];
    assert.deepEqual(out[i], expect, 'transação ' + i + ' viu a org errada');
  }
});

test.after(async () => { await pool.end(); });
// Nota: o container pf-rls fica a correr em 5433 para as rondas 05/06 (413, rate limit).
// Recriar: docker run -d --rm --name pf-rls -e POSTGRES_PASSWORD=rls -e POSTGRES_USER=rls -p 5433:5432 postgres:16
