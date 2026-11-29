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
    ['BEGIN', 'UPDATE', 'SELECT', 'SELECT', 'COMMIT'],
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
  assert.ok(!pool.statements.some((s) => s.startsWith('SELECT')));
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
