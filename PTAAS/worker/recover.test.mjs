// Recuperação de runs órfãos — executa o recoverStale REAL (worker/recover.mjs)
// contra um pool falso que grava as queries. Não precisa de Postgres.
// Corre: node --test worker/recover.test.mjs
//
// O que isto prova: a forma do código dos dois ramos (bypassRls e RLS), a ordem
// BEGIN → UPDATE → credit_close_run → COMMIT, o rollback em falha e que os logs
// e o retorno executam (o bug de escopo de `res` lançava ReferenceError aqui).
// O que NÃO prova: atomicidade real no banco — isso precisa de Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { recoverStale } from './recover.mjs';

/**
 * Pool falso. `runs` são as linhas que o UPDATE devolve; `refundFails` faz o
 * credit_close_run lançar para o run indicado.
 */
function fakePool({ runs = [], refundFails = null, amount = 15 } = {}) {
  const statements = [];
  let released = 0;
  const client = {
    async query(sql, params) {
      const text = String(sql).trim();
      statements.push(text.split('\n')[0].trim().slice(0, 60));
      if (text === 'BEGIN' || text === 'COMMIT' || text === 'ROLLBACK') {
        return { rows: [], rowCount: 0 };
      }
      if (text.startsWith('SELECT pg_try_advisory_xact_lock')) {
        return { rows: [{ ok: true }], rowCount: 1 };
      }
      if (text.startsWith('SELECT set_config')) {
        // withOrg: app.org_id posto na transação (ramo RLS).
        return { rows: [{ set_config: params[0] }], rowCount: 1 };
      }
      if (text.includes('UPDATE runs')) {
        // Ramo RLS passa [orgId, staleSec]; o bypass passa [staleSec].
        const rows =
          params.length === 2 ? runs.filter((r) => r.org_id === params[0]) : runs;
        return { rows, rowCount: rows.length };
      }
      if (text.includes('credit_close_run')) {
        if (refundFails && params[0] === refundFails) {
          throw new Error('boom: credit_close_run');
        }
        return { rows: [{ amount }], rowCount: 1 };
      }
      throw new Error(`query inesperada: ${text}`);
    },
    release() {
      released += 1;
    },
  };
  return {
    statements,
    get released() {
      return released;
    },
    async connect() {
      return client;
    },
    // Ramo RLS: withOrg usa connect(); nada aqui usa pool.query direto.
    async query() {
      throw new Error('pool.query direto não deve ser usado');
    },
  };
}

function collectLogs() {
  const records = [];
  const log = (level, event, fields = {}) => records.push({ level, event, ...fields });
  return { records, log };
}

test('bypassRls: run órfão vira error, reembolsa e loga (sem ReferenceError)', async () => {
  const pool = fakePool({
    runs: [
      { id: 'r1', org_id: 'o1' },
      { id: 'r2', org_id: 'o2' },
    ],
  });
  const { records, log } = collectLogs();

  const recovered = await recoverStale(pool, async () => [], 60, true, log);

  assert.equal(recovered, 2);
  assert.deepEqual(
    pool.statements.map((s) => s.split(' ')[0]),
    ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'SELECT', 'COMMIT'],
  );
  assert.equal(pool.released, 1);
  const stale = records.filter((r) => r.event === 'run.stale_recovered');
  assert.deepEqual(
    stale.map((r) => r.runId),
    ['r1', 'r2'],
  );
  assert.equal(records.filter((r) => r.event === 'credit.refunded').length, 2);
});

test('bypassRls: falha no refund faz ROLLBACK, propaga e não loga recuperação', async () => {
  const pool = fakePool({
    runs: [
      { id: 'r1', org_id: 'o1' },
      { id: 'r2', org_id: 'o2' },
    ],
    refundFails: 'r2',
  });
  const { records, log } = collectLogs();

  await assert.rejects(recoverStale(pool, async () => [], 60, true, log), /boom/);

  assert.ok(pool.statements.includes('ROLLBACK'), 'esperava ROLLBACK');
  assert.ok(!pool.statements.includes('COMMIT'), 'não pode haver COMMIT parcial');
  assert.equal(pool.released, 1, 'conexão devolvida ao pool');
  assert.equal(records.filter((r) => r.event === 'run.stale_recovered').length, 0);
});

test('bypassRls: sem órfãos devolve 0 e não tenta refund', async () => {
  const pool = fakePool({ runs: [] });
  const { records, log } = collectLogs();

  const recovered = await recoverStale(pool, async () => [], 60, true, log);

  assert.equal(recovered, 0);
  assert.equal(records.length, 0);
  assert.ok(!pool.statements.some((s) => s.includes('credit_close_run')));
});

test('staleSec 0 desliga a recuperação sem tocar no pool', async () => {
  const pool = fakePool({ runs: [{ id: 'r1', org_id: 'o1' }] });
  const recovered = await recoverStale(pool, async () => [], 0, true, () => {});
  assert.equal(recovered, 0);
  assert.equal(pool.statements.length, 0);
});

test('ramo RLS: por org, com refund na mesma transação por run', async () => {
  const pool = fakePool({ runs: [{ id: 'r1', org_id: 'o1' }] });
  const { records, log } = collectLogs();

  const recovered = await recoverStale(pool, async () => ['o1'], 60, false, log);

  assert.equal(recovered, 1);
  assert.deepEqual(
    pool.statements.map((s) => s.split(' ')[0]),
    ['BEGIN', 'SELECT', 'UPDATE', 'SELECT', 'COMMIT'],
  );
  assert.ok(records.some((r) => r.event === 'run.stale_recovered' && r.runId === 'r1'));
});

test('ramo RLS: falha de uma org é isolada e logada, não derruba as outras', async () => {
  // Org o1 falha no refund; org o2 não tem órfãos.
  const pool = fakePool({ runs: [{ id: 'r1', org_id: 'o1' }], refundFails: 'r1' });
  const { records, log } = collectLogs();

  const recovered = await recoverStale(pool, async () => ['o1', 'o2'], 60, false, log);

  assert.equal(recovered, 0);
  assert.ok(pool.statements.includes('ROLLBACK'));
  assert.ok(records.some((r) => r.event === 'run.stale_recover_failed' && r.orgId === 'o1'));
});

// ----------------------------------------------------------------------------
// Testes contra Postgres real. Pulam sem as duas URLs. Recusam qualquer BD cujo
// nome não termine em `_test`: o ramo bypass recupera TODOS os runs stale.
// Corre (BD de teste, migrations 0001-0004 + policies.sql + grants.sql aplicadas):
//   RECOVER_TEST_ADMIN_URL=postgres://profanus:…@127.0.0.1:5433/profanus_worker_test \
//   RECOVER_TEST_RLS_URL=postgres://rls:…@127.0.0.1:5433/profanus_worker_test \
//   node --test worker/recover.test.mjs

const requireFromApp = createRequire(new URL('../app/package.json', import.meta.url));
const { Pool } = requireFromApp('pg');

const ADMIN_URL = process.env.RECOVER_TEST_ADMIN_URL || '';
const RLS_URL = process.env.RECOVER_TEST_RLS_URL || '';
const DB_SKIP =
  ADMIN_URL && RLS_URL ? false : 'defina RECOVER_TEST_ADMIN_URL e RECOVER_TEST_RLS_URL (BD *_test)';

function assertTestDb(url) {
  const name = new URL(url).pathname.replace(/^\//, '');
  if (!/_test$/.test(name)) {
    throw new Error(`recusado: BD "${name}" não termina em _test`);
  }
}

/** Org própria (uuids novos): 1 run stale + reserva, 1 run fresco + reserva. */
async function seedOrg(admin, balance) {
  const orgId = randomUUID();
  const assetId = randomUUID();
  const staleRun = randomUUID();
  const freshRun = randomUUID();
  await admin.query('INSERT INTO orgs (id, name, slug) VALUES ($1, $2, $3)', [
    orgId,
    'Recover test',
    `recover-test-${orgId}`,
  ]);
  await admin.query('INSERT INTO credit_wallets (org_id, balance) VALUES ($1, $2)', [orgId, balance]);
  await admin.query(
    "INSERT INTO assets (id, org_id, kind, value, verify_token) VALUES ($1, $2, 'domain', $3, 't')",
    [assetId, orgId, `${orgId.slice(0, 8)}.recover.test`],
  );
  await admin.query(
    "INSERT INTO runs (id, org_id, asset_id, state, started_at) VALUES ($1, $2, $3, 'running', now() - interval '2 hours')",
    [staleRun, orgId, assetId],
  );
  await admin.query(
    "INSERT INTO runs (id, org_id, asset_id, state, started_at) VALUES ($1, $2, $3, 'running', now())",
    [freshRun, orgId, assetId],
  );
  await admin.query(
    "INSERT INTO credit_reservations (org_id, run_id, amount, state) VALUES ($1, $2, 15, 'reserved')",
    [orgId, staleRun],
  );
  await admin.query(
    "INSERT INTO credit_reservations (org_id, run_id, amount, state) VALUES ($1, $2, 15, 'reserved')",
    [orgId, freshRun],
  );
  return { orgId, staleRun, freshRun };
}

/** Estado lido com o superuser (vê tudo). */
async function snapshot(admin, orgId) {
  const runs = await admin.query('SELECT id, state, counters FROM runs WHERE org_id = $1', [orgId]);
  const res = await admin.query('SELECT run_id, state FROM credit_reservations WHERE org_id = $1', [orgId]);
  const wallet = await admin.query('SELECT balance FROM credit_wallets WHERE org_id = $1', [orgId]);
  const refunds = await admin.query(
    "SELECT reference, count(*)::int AS n FROM credit_transactions WHERE org_id = $1 AND kind = 'refund' GROUP BY reference",
    [orgId],
  );
  const byRun = (rows, id) => rows.find((r) => r.id === id || r.run_id === id);
  return {
    balance: wallet.rows[0].balance,
    run: (id) => byRun(runs.rows, id),
    reservation: (id) => byRun(res.rows, id)?.state,
    refunds: (id) => refunds.rows.find((r) => r.reference === id)?.n ?? 0,
  };
}

async function cleanup(admin, orgIds) {
  for (const orgId of orgIds) {
    await admin.query('DELETE FROM orgs WHERE id = $1', [orgId]);
  }
}

test('BD bypass (superuser): stale → error + refund atómico; fresco intocado; sem re-refund', { skip: DB_SKIP }, async () => {
  assertTestDb(ADMIN_URL);
  const admin = new Pool({ connectionString: ADMIN_URL, max: 2 });
  const { orgId, staleRun, freshRun } = await seedOrg(admin, 70);
  try {
    const { records, log } = collectLogs();
    const n = await recoverStale(admin, async () => [], 60, true, log);
    assert.ok(n >= 1, 'esperava ao menos o run stale recuperado');

    const s = await snapshot(admin, orgId);
    assert.equal(s.run(staleRun).state, 'error');
    assert.equal(s.run(staleRun).counters.worker_lost, 1);
    assert.equal(s.reservation(staleRun), 'refunded');
    assert.equal(s.refunds(staleRun), 1);
    assert.equal(s.balance, 85, 'saldo 70 + refund 15');
    assert.equal(s.run(freshRun).state, 'running', 'run fresco não pode ser tocado');
    assert.equal(s.reservation(freshRun), 'reserved');
    assert.ok(records.some((r) => r.event === 'credit.refunded' && r.runId === staleRun && r.amount === 15));

    // Segunda passagem: nada a recuperar para este org, nenhum refund extra.
    await recoverStale(admin, async () => [], 60, true, log);
    const s2 = await snapshot(admin, orgId);
    assert.equal(s2.balance, 85);
    assert.equal(s2.refunds(staleRun), 1);
  } finally {
    await cleanup(admin, [orgId]);
    await admin.end();
  }
});

test('BD RLS (rls NOBYPASSRLS): mesma garantia com org posta; outra org intocada', { skip: DB_SKIP }, async () => {
  assertTestDb(RLS_URL);
  const admin = new Pool({ connectionString: ADMIN_URL, max: 2 });
  const rls = new Pool({ connectionString: RLS_URL, max: 2 });
  const mine = await seedOrg(admin, 70);
  const other = await seedOrg(admin, 70);
  try {
    const { records, log } = collectLogs();
    const n = await recoverStale(rls, async () => [mine.orgId], 60, false, log);
    assert.equal(n, 1, 'só o run stale da org passada');

    const s = await snapshot(admin, mine.orgId);
    assert.equal(s.run(mine.staleRun).state, 'error');
    assert.equal(s.reservation(mine.staleRun), 'refunded');
    assert.equal(s.refunds(mine.staleRun), 1);
    assert.equal(s.balance, 85);
    assert.equal(s.run(mine.freshRun).state, 'running');
    assert.ok(records.some((r) => r.event === 'run.stale_recovered' && r.runId === mine.staleRun));

    // A outra org não está na lista: o run stale dela continua running, sem refund.
    const o = await snapshot(admin, other.orgId);
    assert.equal(o.run(other.staleRun).state, 'running');
    assert.equal(o.reservation(other.staleRun), 'reserved');
    assert.equal(o.balance, 70);
  } finally {
    await cleanup(admin, [mine.orgId, other.orgId]);
    await admin.end();
    await rls.end();
  }
});
