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

test('final_ok_settles_the_reservation_and_closes_done', { skip: !HAS_DB }, async () => {
  const runId = await seedRun('live', true);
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
  const retry = await callback(payload, { nonce: n });
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(retry.body.idempotent, false);
  assert.equal((await runRow(runId)).state, 'done');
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

test('final_done_auto_delivers_report_and_portal_link_idempotently', { skip: !HAS_DB }, async () => {
  const { GET: portalReportGet } = (await import(
    '../app/p/[token]/report/route.ts'
  )) as typeof import('../app/p/[token]/report/route');
  const { deliverCompletedRun } = (await import(
    '../lib/operator/deliver.ts'
  )) as typeof import('../lib/operator/deliver');
  const { dbDeliverStore } = (await import(
    '../lib/operator/store.ts'
  )) as typeof import('../lib/operator/store');

  const prevPortal = process.env.PROFANUS_PORTAL_SECRET;
  const prevResend = process.env.RESEND_API_KEY;
  process.env.PROFANUS_PORTAL_SECRET = 'portal-secret-test-t2-0123456789abcdef';
  delete process.env.RESEND_API_KEY;

  try {
    // Owner necessário para o destinatário padrão da entrega automática.
    await withTenant(ORG, (tx) =>
      tx.execute(sql`
        INSERT INTO users (org_id, email, password_hash, role)
        VALUES (${ORG}::uuid, 'owner-cb@example.com.br', 'x', 'owner')
        ON CONFLICT (email) DO NOTHING
      `),
    );

    const runId = await seedRun('live', true);
    const n1 = nonce();
    const payload = finalOk(runId);

    // 1. Callback final -> run done + report selado + delivery (failed sem RESEND_API_KEY, sem quebrar 200) + portalUrl.
    const r1 = await callback(payload, { nonce: n1 });
    assert.equal(r1.status, 200, JSON.stringify(r1.body));
    assert.equal(r1.body.idempotent, false);
    assert.equal((await runRow(runId)).state, 'done');
    assert.equal(typeof r1.body.portalUrl, 'string');
    assert.match(r1.body.portalUrl as string, /\/p\/v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    assert.equal((r1.body.delivery as { state: string }).state, 'failed');

    const delCount1 = (await q<{ n: number }>(`SELECT count(*)::int n FROM deliveries WHERE run_id='${runId}'`))[0]!.n;
    const repCount1 = (await q<{ n: number }>(`SELECT count(*)::int n FROM reports WHERE run_id='${runId}'`))[0]!.n;
    assert.equal(delCount1, 1);
    assert.equal(repCount1, 1);

    // Link /p/<token> abre o laudo selado.
    const token = (r1.body.portalUrl as string).split('/p/')[1]!;
    const portalRes = await portalReportGet(
      new Request(`https://app.profanus.test/p/${token}/report?run=${runId}`),
      { params: Promise.resolve({ token }) },
    );
    assert.equal(portalRes.status, 200);
    const md = await portalRes.text();
    assert.ok(md.includes(runId), 'laudo do portal deve conter o runId');

    // 2. Segundo callback idêntico (mesmo nonce) não altera contagens.
    const r2 = await callback(payload, { nonce: n1 });
    assert.equal(r2.status, 200);
    assert.equal(r2.body.idempotent, true);
    const delCount2 = (await q<{ n: number }>(`SELECT count(*)::int n FROM deliveries WHERE run_id='${runId}'`))[0]!.n;
    const repCount2 = (await q<{ n: number }>(`SELECT count(*)::int n FROM reports WHERE run_id='${runId}'`))[0]!.n;
    assert.equal(delCount2, 1);
    assert.equal(repCount2, 1);

    // 3. deliverCompletedRun em run já entregue não tenta e-mail novamente.
    let mailCalls = 0;
    const dupDeliver = await deliverCompletedRun(
      { runId, orgId: ORG, baseUrl: 'https://app.profanus.test' },
      {
        store: dbDeliverStore,
        mailer: async () => {
          mailCalls += 1;
          return { ok: true, providerId: 're_test' };
        },
      },
    );
    assert.equal(dupDeliver?.idempotent, true);
    assert.equal(mailCalls, 0);
  } finally {
    if (prevPortal === undefined) delete process.env.PROFANUS_PORTAL_SECRET;
    else process.env.PROFANUS_PORTAL_SECRET = prevPortal;
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
  }
});
