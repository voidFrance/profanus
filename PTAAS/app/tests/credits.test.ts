// Créditos — prova do ledger, do débito idempotente e do fechamento único.
// Corre: DATABASE_URL=postgres://rls:profanus@127.0.0.1:5433/profanus node --test tests/credits.test.ts
// Sem DATABASE_URL os testes fazem skip (não fingem). Assume 0004 + policies aplicados.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';
import {
  DuplicateReservationError,
  InsufficientCreditsError,
  reserveForRun,
} from '../lib/credits.ts';

const HAS_DB = !!process.env.DATABASE_URL;
const A = '33333333-3333-3333-3333-333333333333';
const RUN_PREFIX = '44444444-4444-4444-4444-44444444444';

/** Primeira linha de um result, com falha clara quando não há nenhuma. */
function firstRow(res: { rows: unknown[] }): any {
  assert.ok(res.rows.length > 0, 'esperava ao menos uma linha');
  return res.rows[0];
}

/** Org + carteira + custos, idempotente: limpa o rastro dos testes anteriores. */
async function seedOrgWithWallet(balance: number) {
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES (${A}::uuid, 'Org Creditos', 'org-creditos')
     ON CONFLICT (id) DO NOTHING`,
  );
  // Runs de teste primeiro (cascata limpa reservations), depois o ledger.
  await pool.query(`DELETE FROM runs WHERE id::text LIKE ${RUN_PREFIX + '%'}::text`);
  await withTenant(A, (tx) =>
    tx.execute(sql`DELETE FROM credit_transactions WHERE reference LIKE ${RUN_PREFIX + '%'}`),
  );
  await withTenant(A, (tx) =>
    tx.execute(sql`DELETE FROM assets WHERE value = 'credits.example'`),
  );
  await pool.query(
    `INSERT INTO credit_wallets (org_id, balance) VALUES (${A}::uuid, ${balance})
     ON CONFLICT (org_id) DO UPDATE SET balance = ${balance}`,
  );
}

/** Cria um run pendente "dono" da reserva (FK run_id). */
async function seedRun(suffix: string): Promise<string> {
  const runId = RUN_PREFIX + suffix;
  const asset = await pool.query(
    `INSERT INTO assets (org_id, kind, value, verify_token)
     SELECT org_id, 'domain', 'credits.example', 't' FROM orgs WHERE id = ${A}::uuid
     RETURNING id`,
  );
  await pool.query(
    `INSERT INTO runs (id, org_id, asset_id, state)
     VALUES (${runId}::uuid, ${A}::uuid, ${firstRow(asset).id}::uuid, 'pending')`,
  );
  return runId;
}

async function seedCosts() {
  await pool.query(
    `INSERT INTO credit_costs (key, credits, note) VALUES ('run.standard', 15, 'teste')
     ON CONFLICT (key) DO UPDATE SET credits = 15`,
  );
}

test('SEED custos, org e carteira (100 creditos)', { skip: !HAS_DB }, async () => {
  await seedCosts();
  await seedOrgWithWallet(100);
});

test('reserva debita a carteira e grava ledger', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('1');
  const { cost, balance } = await withTenant(A, (tx) =>
    reserveForRun(tx, A, runId, 'standard'),
  );
  assert.equal(cost, 15);
  assert.equal(balance, 85);

  const txRows = await withTenant(A, (tx) =>
    tx.execute(
      sql`SELECT kind, delta, balance_after FROM credit_transactions WHERE reference = ${runId}`,
    ),
  );
  const txRow = firstRow(txRows);
  assert.deepEqual(
    { kind: txRow.kind, delta: txRow.delta, after: txRow.balance_after },
    { kind: 'reservation', delta: -15, after: 85 },
  );
});

test('settle fecha a reserva sem mexer no saldo; segunda chamada e no-op', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(100);
  const runId = await seedRun('2');
  await withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard'));

  const first = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'done', ${A}::uuid) AS amount`),
  );
  assert.equal(Number(firstRow(first).amount), 15);

  const second = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'done', ${A}::uuid) AS amount`),
  );
  assert.equal(Number(firstRow(second).amount), 0);

  const wallet = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet).balance, 85);

  const settlements = await withTenant(A, (tx) =>
    tx.execute(
      sql`SELECT count(*)::int AS n FROM credit_transactions WHERE reference = ${runId} AND kind = 'settlement'`,
    ),
  );
  assert.equal(firstRow(settlements).n, 1);
});

test('refund devolve o saldo; corrida de fechamento paga uma vez', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(100);
  const runId = await seedRun('3');
  await withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')); // 100 - 15 = 85

  const refund = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'error', ${A}::uuid) AS amount`),
  );
  assert.equal(Number(firstRow(refund).amount), 15);

  // Callback repetido / corrida com recovery do worker: nada extra.
  const again = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'error', ${A}::uuid) AS amount`),
  );
  assert.equal(Number(firstRow(again).amount), 0);

  const wallet = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet).balance, 85);

  const refunds = await withTenant(A, (tx) =>
    tx.execute(
      sql`SELECT count(*)::int AS n FROM credit_transactions WHERE reference = ${runId} AND kind = 'refund'`,
    ),
  );
  assert.equal(firstRow(refunds).n, 1);
});

test('saldo insuficiente rejeita com InsufficientCreditsError', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(5); // menor que o custo 15
  const runId = await seedRun('4');
  await assert.rejects(
    () => withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')),
    (err: unknown) =>
      err instanceof InsufficientCreditsError && err.required === 15 && err.balance === 5,
  );
});

test('org B nao fecha reserva da org A (prova de posse no org_id)', { skip: !HAS_DB }, async (t) => {
  // O Postgres ignora FORCE RLS para superuser/BYPASSRLS; o skip e honesto.
  const who = await pool.query<{ bypass: boolean }>(
    'SELECT COALESCE(rolsuper OR rolbypassrls, false) AS bypass FROM pg_roles WHERE rolname = current_user',
  );
  if (firstRow(who).bypass) {
    t.skip('role e superuser/BYPASSRLS: RLS nao se aplica a este role');
    return;
  }
  const B = '55555555-5555-5555-5555-555555555555';
  // Org B (sem carteira): a funcao nao encontra a reserva de A quando recebe o
  // org de quem pergunta — zero linhas, saldo de A intacto.
  const before = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  const result = await withTenant(B, (tx) =>
    tx.execute(
      sql`SELECT credit_close_run(${RUN_PREFIX + '1'}::uuid, 'done', ${B}::uuid) AS amount`,
    ),
  );
  assert.equal(Number(firstRow(result).amount), 0);
  const after = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(after).balance, firstRow(before).balance);
});

test('guard: run done nao volta a error nem re-refunda (contrato do updateRunDirect)', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(100);
  const runId = await seedRun('5');
  await withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')); // 85
  await withTenant(A, (tx) =>
    tx.execute(sql`UPDATE runs SET state = 'done', finished_at = now() WHERE id = ${runId}::uuid`),
  );
  await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'done', ${A}::uuid)`),
  );

  // A guarda que o worker usa antes de marcar error: run 'done' nao casa.
  const guard = await withTenant(A, (tx) =>
    tx.execute(
      sql`UPDATE runs SET state = 'error' WHERE id = ${runId}::uuid AND state IN ('pending', 'running')`,
    ),
  );
  assert.equal(guard.rowCount, 0);

  // Corrida tardia de fechamento: reserva ja settled → 0, saldo intacto.
  const close = await withTenant(A, (tx) =>
    tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'error', ${A}::uuid) AS amount`),
  );
  assert.equal(Number(firstRow(close).amount), 0);

  const wallet = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet).balance, 85);
});

test('recovery: error + refund na mesma transacao (ou tudo, ou nada)', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(100);
  const runId = await seedRun('6');
  await withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')); // 85

  // Forma do recoverStale (path RLS): UPDATE error e close no mesmo tx. Falha no
  // meio → ROLLBACK: run volta a running, reserva fica reserved, saldo intacto.
  await withTenant(A, async (tx) => {
    const upd = await tx.execute(
      sql`UPDATE runs SET state = 'error', finished_at = now() WHERE id = ${runId}::uuid AND state = 'running'`,
    );
    assert.equal(upd.rowCount, 1);
    await tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'error', ${A}::uuid)`);
    throw new Error('rollback proposital');
  }).catch(() => {});

  const run = await pool.query(`SELECT state FROM runs WHERE id = ${runId}::uuid`);
  assert.equal(firstRow(run).state, 'running');
  const wallet = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet).balance, 85);

  // Caminho feliz: error + refund persistem juntos.
  await withTenant(A, async (tx) => {
    await tx.execute(
      sql`UPDATE runs SET state = 'error', finished_at = now() WHERE id = ${runId}::uuid AND state = 'running'`,
    );
    await tx.execute(sql`SELECT credit_close_run(${runId}::uuid, 'error', ${A}::uuid)`);
  });
  const run2 = await pool.query(`SELECT state FROM runs WHERE id = ${runId}::uuid`);
  assert.equal(firstRow(run2).state, 'error');
  const wallet2 = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet2).balance, 100);
});

test('reserva duplicada morre antes de debitar (achado 4 do Corvo)', { skip: !HAS_DB }, async () => {
  await seedOrgWithWallet(100);
  const runId = await seedRun('7');
  await withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')); // 85

  // Mesmo run, segunda reserva: UNIQUE(run_id) casa e o erro vem ANTES do UPDATE
  // da carteira — saldo intacto, ledger com uma reservation só.
  await assert.rejects(
    () => withTenant(A, (tx) => reserveForRun(tx, A, runId, 'standard')),
    (err: unknown) => err instanceof DuplicateReservationError,
  );

  const wallet = await pool.query(`SELECT balance FROM credit_wallets WHERE org_id = ${A}::uuid`);
  assert.equal(firstRow(wallet).balance, 85);

  const reservations = await withTenant(A, (tx) =>
    tx.execute(
      sql`SELECT count(*)::int AS n FROM credit_transactions WHERE reference = ${runId} AND kind = 'reservation'`,
    ),
  );
  assert.equal(firstRow(reservations).n, 1);
});

test('state_conflict: error final em run done → 409 SEM nenhuma escrita (achado 3)', { skip: !HAS_DB }, async () => {
  // A transação do withTenant commita ao retornar: o 409 tem de sair ANTES dos
  // inserts, senão coverage/phases/findings ficam gravados.
  register(new URL('./esm-alias-loader.mjs', import.meta.url));
  const { POST } = (await import('../app/api/internal/run-callback/route.ts')) as typeof import('../app/api/internal/run-callback/route');
  const { sign, HMAC_SIG_HEADER, HMAC_TS_HEADER } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');

  await seedOrgWithWallet(100);
  const runId = await seedRun('8');
  await pool.query(`UPDATE runs SET state = 'done', finished_at = now() WHERE id = ${runId}::uuid`);

  const body = JSON.stringify({
    runId,
    orgId: A,
    stage: 'e5',
    state: 'error',
    final: true,
    findings: [
      { severity: 'low', confidence: 'info', title: 'nao deve gravar', evidencePath: 'x' },
    ],
  });
  const ts = Math.floor(Date.now() / 1000);
  const res = await POST(
    new Request('http://127.0.0.1/api/internal/run-callback', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [HMAC_TS_HEADER]: String(ts),
        [HMAC_SIG_HEADER]: sign(body, ts),
      },
      body,
    }),
  );
  assert.equal(res.status, 409);

  const count = async (table: string) =>
    Number(firstRow(await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE run_id = ${runId}::uuid`)).n);
  assert.equal(await count('coverage'), 0, 'coverage nao pode ser gravada num 409');
  assert.equal(await count('phases'), 0, 'phases nao pode ser gravada num 409');
  assert.equal(await count('findings'), 0, 'findings nao pode ser gravados num 409');

  const run = firstRow(await pool.query(`SELECT state FROM runs WHERE id = ${runId}::uuid`));
  assert.equal(run.state, 'done');
});

test.after(async () => {
  await pool.end();
});
