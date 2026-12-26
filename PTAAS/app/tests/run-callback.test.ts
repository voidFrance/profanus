// Corre com DATABASE_URL de um Postgres efêmero (scripts/ephemeral-pg.sh) migrado.
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { sign } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
const { POST } = (await import(
  '../app/api/internal/run-callback/route.ts'
)) as typeof import('../app/api/internal/run-callback/route');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SLUG = 'org-run-callback';
const SHA = 'ab'.repeat(32);
let seq = 0;

const nonce = () => `cb-${process.pid}-${Date.now()}-${++seq}`.padEnd(16, '0');

async function q<T = any>(text: string): Promise<T[]> {
  return (await withTenant(ORG, (tx) => tx.execute(sql.raw(text)))).rows as T[];
}

async function seedRun(mode: 'live' | 'fixture', reserve: boolean, scopeSha: string | null = SHA) {
  const assetId = randomUUID();
  const runId = randomUUID();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token)
      VALUES (${assetId}::uuid, ${ORG}::uuid, 'domain', ${`cb-${assetId.slice(0, 8)}.example.test`}, 't')`);
    await tx.execute(sql`
      INSERT INTO runs (id, org_id, asset_id, state, mode, scope_sha256)
      VALUES (${runId}::uuid, ${ORG}::uuid, ${assetId}::uuid, 'running', ${mode}, ${scopeSha})`);
    if (reserve) {
      await tx.execute(sql`UPDATE credit_wallets SET balance = 85 WHERE org_id = ${ORG}::uuid`);
      await tx.execute(sql`
        INSERT INTO credit_reservations (org_id, run_id, amount, state)
        VALUES (${ORG}::uuid, ${runId}::uuid, 15, 'reserved')`);
    }
  });
  return runId;
}

const balance = async () =>
  (await q<{ balance: number }>(`SELECT balance FROM credit_wallets WHERE org_id='${ORG}'`))[0]!.balance;
const runRow = async (id: string) =>
  (await q<{ state: string }>(`SELECT state FROM runs WHERE id='${id}'`))[0]!;
const reservation = async (id: string) =>
  (await q<{ state: string }>(`SELECT state FROM credit_reservations WHERE run_id='${id}'`))[0]?.state;

async function callback(
  payload: Record<string, unknown>,
  opts: { nonce?: string; tsOffset?: number } = {},
) {
  const body = JSON.stringify(payload);
  const n = opts.nonce ?? nonce();
  const ts = Math.floor(Date.now() / 1000) + (opts.tsOffset ?? 0);
  const res = await POST(
    new Request('https://app.profanus.test/api/internal/run-callback', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-prof-ts': String(ts),
        'x-prof-nonce': n,
        'x-prof-sig': sign(body, ts, n),
      },
      body,
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

const finalOk = (runId: string, extra: Record<string, unknown> = {}) => ({
  runId,
  orgId: ORG,
  stage: 'worker',
  state: 'done',
  final: true,
  engineExitCode: 0,
  scopeSha256: SHA,
  evidenceCount: 0,
  phases: [],
  findings: [],
  ...extra,
});

test.before(async () => {
  if (!HAS_DB) return;
  process.env.PROFANUS_HMAC = 'run-callback-hmac-secret-32-bytes-ok';
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Callback', '${SLUG}')`);
  await withTenant(ORG, (tx) =>
    tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG}::uuid, 85)`),
  );
});

test.after(async () => {
  if (HAS_DB) await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.end();
});

test('two_callbacks_in_the_same_second_both_get_200', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', false);
  const a = await callback({ runId, orgId: ORG, stage: 'e0', state: 'done', findings: [] }, { tsOffset: 7 });
  const b = await callback({ runId, orgId: ORG, stage: 'e1', state: 'done', findings: [] }, { tsOffset: 7 });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.equal(b.status, 200, JSON.stringify(b.body));
  assert.equal(a.body.idempotent, false);
  assert.equal(b.body.idempotent, false);
  assert.equal((await runRow(runId)).state, 'running');
});

test('retry_with_same_nonce_and_body_is_idempotent_without_reprocessing', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', false);
  const n = nonce();
  const payload = {
    runId, orgId: ORG, stage: 'e2', state: 'done',
    findings: [{ severity: 'low', confidence: 'info', title: 'f', evidencePath: 'e/x.json' }],
  };
  const first = await callback(payload, { nonce: n });
  const retry = await callback(payload, { nonce: n, tsOffset: 3 });
  assert.equal(first.status, 200);
  assert.deepEqual([retry.status, retry.body.idempotent], [200, true]);
  assert.equal((await q<{ n: number }>(`SELECT count(*)::int n FROM findings WHERE run_id='${runId}'`))[0]!.n, 1);
});

test('same_nonce_different_body_gets_409_nonce_conflict', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', false);
  const n = nonce();
  assert.equal((await callback({ runId, orgId: ORG, stage: 'e0', state: 'done' }, { nonce: n })).status, 200);
  const conflict = await callback({ runId, orgId: ORG, stage: 'e1', state: 'done' }, { nonce: n });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, 'nonce_conflict');
});

test('missing_nonce_gets_401', { skip: !HAS_DB }, async () => {
  const body = JSON.stringify({ runId: randomUUID(), orgId: ORG, stage: 'e0' });
  const ts = Math.floor(Date.now() / 1000);
  const res = await POST(
    new Request('https://app.profanus.test/api/internal/run-callback', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-prof-ts': String(ts), 'x-prof-sig': sign(body, ts, 'z'.repeat(16)) },
      body,
    }),
  );
  assert.equal(res.status, 401);
  assert.equal(((await res.json()) as { reason: string }).reason, 'missing_nonce');
});

async function completeStages(runId: string, stages = ['e0','e1','e2','e3','e3e','e4','e5']) {
  for (const stage of stages) {
    const response = await callback({ runId, orgId: ORG, stage, state: 'done', final: false });
    assert.equal(response.status, 200, JSON.stringify(response.body));
  }
}

test('three of seven phases refund once and record missing stages', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  await completeStages(runId, ['e3e', 'e4']);
  const final = finalOk(runId, { stage: 'e5' });
  assert.equal((await callback(final)).status, 200);
  assert.equal((await runRow(runId)).state, 'error');
  assert.equal(await reservation(runId), 'refunded');
  assert.equal((await callback(final)).body.idempotent, true);
  assert.equal(await balance(), 100);
  const audit = await q(`SELECT payload FROM audit_log WHERE action='run.callback'
    AND payload->>'runId'='${runId}' AND payload->>'final'='true'`);
  assert.equal(audit.length, 1);
  assert.deepEqual(audit[0].payload.missingStages, ['e0','e1','e2','e3']);
});

test('reported callback failures prevent settlement despite seven phases', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  await completeStages(runId);
  await callback(finalOk(runId, { counters: { callback_failed: 1 } }));
  assert.equal(await reservation(runId), 'refunded');
});

test('final_ok_settles_the_reservation_and_closes_done', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  await completeStages(runId);
  const r = await callback(finalOk(runId));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await runRow(runId)).state, 'done');
  assert.equal(await reservation(runId), 'settled');
});

test('final_error_refunds_the_reservation', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  const r = await callback(finalOk(runId, { state: 'error' }));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await runRow(runId)).state, 'error');
  assert.equal(await reservation(runId), 'refunded');
  assert.equal(await balance(), 100);
});

test('final_with_nonzero_engine_exit_and_no_evidence_closes_error_and_refunds', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  const r = await callback(
    finalOk(runId, { engineExitCode: 4, evidenceCount: 0, counters: { engine_exit_4: 1 } }),
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await runRow(runId)).state, 'error');
  assert.equal(await reservation(runId), 'refunded');
});

test('final_with_scope_sha_mismatch_closes_error', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  const r = await callback(finalOk(runId, { scopeSha256: 'cd'.repeat(32) }));
  assert.equal(r.status, 200);
  assert.equal((await runRow(runId)).state, 'error');
  assert.equal(await reservation(runId), 'refunded');
});

test('final_with_failed_phase_closes_error', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  const r = await callback(finalOk(runId, { phases: [{ name: 'e3', status: 'failed' }] }));
  assert.equal(r.status, 200);
  assert.equal((await runRow(runId)).state, 'error');
});

test('final_evidence_count_above_rows_gets_409_and_writes_nothing', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  const n = nonce();
  const payload = finalOk(runId, { evidenceCount: 3 });
  const r = await callback(payload, { nonce: n });
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'evidence_incomplete');
  assert.equal((await runRow(runId)).state, 'running');
  assert.equal(await reservation(runId), 'reserved');
  // The nonce rolled back with the tx, so the worker's retry is processed, not replayed.
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO evidence (org_id, run_id, path, sha256, bytes)
      SELECT ${ORG}::uuid, ${runId}::uuid, 'e/' || g || '.json', ${SHA}, 1 FROM generate_series(1, 3) g`),
  );
  await completeStages(runId);
  const retry = await callback(payload, { nonce: n });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.idempotent, false);
  assert.equal((await runRow(runId)).state, 'done');
});

test('live_done_before_final_still_closes_run_with_findings_and_coverage', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
  await completeStages(runId, ['e0','e1','e2','e3','e3e','e4']);
  // pollProgress marca e5 como done (counters vazios) antes do callback final chegar.
  const live = await callback({
    runId, orgId: ORG, stage: 'e5', state: 'done', final: false,
    findings: [], coverage: { tested: 0, skipped: 0 }, counters: {},
  });
  assert.equal(live.status, 200, JSON.stringify(live.body));
  const fin = await callback(
    finalOk(runId, {
      stage: 'e5',
      coverage: { tested: 7, skipped: 1, note: 'ok' },
      counters: { 'e5.seconds': 0.03, findings_total: 1 },
      findings: [{ severity: 'low', confidence: 'proved', title: 'F', evidencePath: 'e/r.json' }],
    }),
  );
  assert.equal(fin.status, 200, JSON.stringify(fin.body));
  assert.equal(fin.body.idempotent, false);
  assert.equal((await runRow(runId)).state, 'done');
  assert.equal(await reservation(runId), 'settled');
  const cov = await q<{ tested: number; skipped: number; note: string }>(
    `SELECT tested, skipped, note FROM coverage WHERE run_id='${runId}' AND stage='e5'`,
  );
  assert.equal(cov.length, 1);
  assert.deepEqual([cov[0]!.tested, cov[0]!.skipped, cov[0]!.note], [7, 1, 'ok']);
  const f = await q<{ n: number }>(`SELECT count(*)::int n FROM findings WHERE run_id='${runId}'`);
  assert.equal(f[0]!.n, 1);
  // live done atrasado depois do final não pode zerar a cobertura nem reabrir o run.
  const late = await callback({
    runId, orgId: ORG, stage: 'e5', state: 'done', final: false,
    findings: [], coverage: { tested: 0, skipped: 0 }, counters: {},
  });
  assert.equal(late.status, 200);
  assert.equal(late.body.idempotent, true);
  const covAfter = await q<{ tested: number }>(
    `SELECT tested FROM coverage WHERE run_id='${runId}' AND stage='e5'`,
  );
  assert.equal(covAfter[0]!.tested, 7);
});

test('fixture_final_never_settles_or_refunds', { skip: !HAS_DB }, async () => {
  const before = await balance();
  const ok = await seedRun('fixture', false);
  const err = await seedRun('fixture', false);
  assert.equal((await callback(finalOk(ok))).status, 200);
  assert.equal((await callback(finalOk(err, { state: 'error' }))).status, 200);
  assert.equal((await runRow(ok)).state, 'done');
  assert.equal((await runRow(err)).state, 'error');
  assert.equal(await balance(), before);
  const credit = await q<{ n: number }>(
    `SELECT count(*)::int n FROM credit_transactions WHERE reference IN ('${ok}','${err}')`,
  );
  assert.equal(credit[0]!.n, 0);
});
