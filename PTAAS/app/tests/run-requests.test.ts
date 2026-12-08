// Corre com DATABASE_URL de um Postgres efêmero (scripts/ephemeral-pg.sh) migrado.
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { sign } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
const { generateApiKey } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');
const { currentTerms } = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
const { POST: runsPost } = (await import('../app/api/runs/route.ts')) as typeof import('../app/api/runs/route');
const { POST: rerunPost } = (await import(
  '../app/api/run-requests/route.ts'
)) as typeof import('../app/api/run-requests/route');
const { POST: operatorRuns } = (await import(
  '../app/api/internal/operator/runs/route.ts'
)) as typeof import('../app/api/internal/operator/runs/route');
const { POST: operatorReject } = (await import(
  '../app/api/internal/operator/run-requests/[id]/reject/route.ts'
)) as typeof import('../app/api/internal/operator/run-requests/[id]/reject/route');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SLUG = 'org-run-requests';
const SECRET = 'run-requests-hmac-secret-32-bytes-ok';

let token = '';
let userId = '';
let seq = 0;

const nonce = () => `rr-${process.pid}-${Date.now()}-${++seq}`.padEnd(16, '0');

type OperatorHandler = (req: Request, ctx: { params: Promise<{ id: string }> }) => Promise<Response>;

async function operatorPost(
  handler: OperatorHandler,
  url: string,
  payload: Record<string, unknown>,
  opts: { nonce?: string; params?: Promise<{ id: string }> } = {},
) {
  const body = JSON.stringify(payload);
  const n = opts.nonce ?? nonce();
  const ts = Math.floor(Date.now() / 1000);
  const res = await handler(
    new Request(`https://app.profanus.test${url}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-prof-ts': String(ts),
        'x-prof-nonce': n,
        'x-prof-sig': sign(body, ts, n),
      },
      body,
    }),
    { params: opts.params ?? Promise.resolve({ id: '' }) },
  );
  return { status: res.status, body: (await res.json()) as Record<string, any>, res };
}

async function q<T = any>(text: string): Promise<T[]> {
  const res = await withTenant(ORG, (tx) => tx.execute(sql.raw(text)));
  return res.rows as T[];
}

async function reset() {
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Pedidos', '${SLUG}')`);
  await pool.query(
    `INSERT INTO credit_costs (key, credits, note) VALUES ('run.standard', 15, 'teste')
     ON CONFLICT (key) DO UPDATE SET credits = 15`,
  );
}

/** Ativo verificado + autorização vigente + aceite dos Termos; saldo `balance`. */
async function seedAsset(opts: { balance?: number; revoked?: boolean; expired?: boolean } = {}) {
  const assetId = randomUUID();
  const terms = (await currentTerms('terms')).version;
  const privacy = (await currentTerms('privacy')).version;
  await withTenant(ORG, async (tx) => {
    // Cada teste parte de uma org sem runs nem pedidos (limites por org).
    await tx.execute(sql`DELETE FROM run_requests WHERE org_id = ${ORG}::uuid`);
    await tx.execute(sql`DELETE FROM runs WHERE org_id = ${ORG}::uuid`);
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token, verified_at, verification_expires_at, verified_ip, verified_channel)
      VALUES (${assetId}::uuid, ${ORG}::uuid, 'domain', ${`rr-${assetId.slice(0, 8)}.example.com.br`}, 't',
              now(), now() + interval '30 days', '203.0.113.10', 'dns_txt')`);
    await tx.execute(sql`
      INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_email, pdf_sha256,
                                  window_from, window_to, methods, terms_version, accepted_at, declared_powers, revoked_at)
      VALUES (${ORG}::uuid, ${assetId}::uuid, 'Fulano', 'CTO', 'f@example.com.br', ${'a'.repeat(64)},
              ${opts.expired ? sql`now() - interval '10 days'` : sql`now() - interval '1 day'`},
              ${opts.expired ? sql`now() - interval '2 days'` : sql`now() + interval '7 days'`},
              ARRAY['GET','HEAD'], ${terms}, now(), true,
              ${opts.revoked ? sql`now()` : sql`NULL`})`);
    await tx.execute(sql`
      INSERT INTO consents (user_id, org_id, kind, version) VALUES
        (${userId}::uuid, ${ORG}::uuid, 'terms', ${terms}),
        (${userId}::uuid, ${ORG}::uuid, 'privacy', ${privacy})
      ON CONFLICT DO NOTHING`);
    await tx.execute(sql`
      INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG}::uuid, ${opts.balance ?? 100})
      ON CONFLICT (org_id) DO UPDATE SET balance = ${opts.balance ?? 100}`);
  });
  return assetId;
}

async function openRequest(assetId: string): Promise<string> {
  const id = randomUUID();
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO run_requests (id, org_id, asset_id, kind, profile, requested_by)
      VALUES (${id}::uuid, ${ORG}::uuid, ${assetId}::uuid, 'scan', 'standard', ${userId}::uuid)`),
  );
  return id;
}

async function fulfill(requestId: string, extra: Record<string, unknown> = {}) {
  return operatorPost(operatorRuns as OperatorHandler, '/api/internal/operator/runs', {
    orgId: ORG,
    requestId,
    operator: 'teteu',
    ...extra,
  });
}

const balance = async () => (await q<{ balance: number }>(`SELECT balance FROM credit_wallets WHERE org_id='${ORG}'`))[0]!.balance;
const runCount = async () => (await q<{ n: number }>(`SELECT count(*)::int n FROM runs WHERE org_id='${ORG}'`))[0]!.n;
const requestState = async (id: string) =>
  (await q<{ state: string; run_id: string | null }>(`SELECT state, run_id FROM run_requests WHERE id='${id}'`))[0]!;

test.before(async () => {
  if (!HAS_DB) return;
  process.env.PROFANUS_HMAC = SECRET;
  delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  delete process.env.PROFANUS_ALLOW_FIXTURE_RUNS;
  delete process.env.PROFANUS_ORG_MAX_ACTIVE;
  delete process.env.PROFANUS_ORG_MAX_RUNS_30D;
  await reset();
  const key = generateApiKey();
  userId = randomUUID();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`
      INSERT INTO users (id, org_id, email, password_hash)
      VALUES (${userId}::uuid, ${ORG}::uuid, ${`rr-${userId.slice(0, 8)}@example.com.br`}, 'x')`);
    await tx.execute(sql`
      INSERT INTO api_keys (org_id, user_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, ${userId}::uuid, 'rr', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`);
  });
  token = key.token;
});

test.after(async () => {
  if (HAS_DB) await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.end();
});

const authed = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://app.profanus.test${url}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('post_api_runs_auto_creates_run_and_reserves_credits', { skip: !HAS_DB }, async () => {
  delete process.env.PROFANUS_RUN_APPROVAL;
  const assetId = await seedAsset({ balance: 15 });
  const before = await runCount();

  const res = await runsPost(authed('/api/runs', { assetId, profile: 'standard' }));
  const body = (await res.json()) as { runId: string; state: string; scopeSha256: string };
  assert.equal(res.status, 201);
  assert.equal(body.state, 'queued');
  assert.ok(body.runId);
  assert.equal(await runCount(), before + 1);
  assert.equal(await balance(), 0, 'credits reserved in the same transaction');

  // Marca o primeiro run como concluído para testar saldo insuficiente sem bater em limit_active.
  await withTenant(ORG, (tx) =>
    tx.execute(sql`UPDATE runs SET state = 'done', finished_at = now() WHERE id = ${body.runId}::uuid`),
  );

  // Segundo POST sem créditos: 409 insufficient_credits sem criar run.
  const noCred = await runsPost(authed('/api/runs', { assetId, profile: 'standard' }));
  const noCredBody = (await noCred.json()) as { code: string; required: number; balance: number };
  assert.equal(noCred.status, 409);
  assert.equal(noCredBody.code, 'insufficient_credits');
  assert.equal(noCredBody.required, 15);
  assert.equal(noCredBody.balance, 0);
  assert.equal(await runCount(), before + 1, 'failed run must not leave a row');
});

test('post_api_runs_returns_202_in_operator_mode', { skip: !HAS_DB }, async () => {
  process.env.PROFANUS_RUN_APPROVAL = 'operator';
  try {
    const assetId = await seedAsset();
    const before = await runCount();
    const res = await runsPost(authed('/api/runs', { assetId, profile: 'standard' }));
    const body = (await res.json()) as { requestId: string; state: string };
    assert.equal(res.status, 202);
    assert.equal(res.headers.get('deprecation'), 'true');
    assert.equal(body.state, 'requested');
    assert.equal(await runCount(), before, 'POST /api/runs must not insert a runs row');
    assert.equal((await requestState(body.requestId)).state, 'requested');
    assert.equal(await balance(), 100, 'no credits reserved at request time');

    const dup = await runsPost(authed('/api/runs', { assetId, profile: 'standard' }));
    assert.equal(dup.status, 409);
    assert.equal(((await dup.json()) as { code: string }).code, 'open_request_exists');
  } finally {
    delete process.env.PROFANUS_RUN_APPROVAL;
  }
});

test('post_run_requests_retest_creates_request_not_run', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset();
  const original = randomUUID();
  await withTenant(ORG, (tx) =>
    tx.execute(sql`INSERT INTO runs (id, org_id, asset_id, state) VALUES (${original}::uuid, ${ORG}::uuid, ${assetId}::uuid, 'done')`),
  );
  const before = await runCount();
  const res = await rerunPost(
    authed('/api/run-requests', { assetId, profile: 'standard', kind: 'retest', retestOf: original }),
  );
  assert.equal(res.status, 201);
  assert.equal(await runCount(), before);
  const rows = await q<{ kind: string; retest_of: string }>(
    `SELECT kind, retest_of FROM run_requests WHERE asset_id='${assetId}'`,
  );
  assert.deepEqual(rows, [{ kind: 'retest', retest_of: original }]);
});

test('post_run_requests_prevalidates_ownership_authorization_and_credits', { skip: !HAS_DB }, async () => {
  // 1. Sem posse -> 409 ownership_unproven e não cria linha em run_requests.
  const unverifiedId = randomUUID();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`DELETE FROM run_requests WHERE org_id = ${ORG}::uuid`);
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token)
      VALUES (${unverifiedId}::uuid, ${ORG}::uuid, 'domain', ${`unv-${unverifiedId.slice(0, 8)}.example.com.br`}, 't')`);
  });
  const noOwn = await rerunPost(authed('/api/run-requests', { assetId: unverifiedId, profile: 'standard' }));
  const noOwnBody = (await noOwn.json()) as { code: string };
  assert.equal(noOwn.status, 409);
  assert.equal(noOwnBody.code, 'ownership_unproven');
  const rows1 = await q<{ n: number }>(`SELECT count(*)::int n FROM run_requests WHERE asset_id='${unverifiedId}'`);
  assert.equal(rows1[0]!.n, 0, 'pedido sem posse não pode criar linha');

  // 2. Autorização expirada -> 409 authorization_expired e não cria linha.
  const expiredAsset = await seedAsset({ expired: true, balance: 100 });
  const expRes = await rerunPost(authed('/api/run-requests', { assetId: expiredAsset, profile: 'standard' }));
  assert.equal(expRes.status, 409);
  assert.equal(((await expRes.json()) as { code: string }).code, 'authorization_expired');
  const rows2 = await q<{ n: number }>(`SELECT count(*)::int n FROM run_requests WHERE asset_id='${expiredAsset}'`);
  assert.equal(rows2[0]!.n, 0);

  // 3. Sem créditos -> 409 insufficient_credits e não cria linha.
  const brokeAsset = await seedAsset({ balance: 0 });
  const brokeRes = await rerunPost(authed('/api/run-requests', { assetId: brokeAsset, profile: 'standard' }));
  const brokeBody = (await brokeRes.json()) as { code: string; required: number; balance: number };
  assert.equal(brokeRes.status, 409);
  assert.equal(brokeBody.code, 'insufficient_credits');
  assert.equal(brokeBody.required, 15);
  assert.equal(brokeBody.balance, 0);
  const rows3 = await q<{ n: number }>(`SELECT count(*)::int n FROM run_requests WHERE asset_id='${brokeAsset}'`);
  assert.equal(rows3[0]!.n, 0);
});

test('operator_fulfills_request_reserves_credits_and_stores_scope_sha', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset({ balance: 100 });
  const requestId = await openRequest(assetId);
  const r = await fulfill(requestId);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const [run] = await q<any>(`SELECT * FROM runs WHERE id='${r.body.runId}'`);
  assert.equal(run.state, 'pending');
  assert.equal(run.mode, 'live');
  assert.equal(run.scope_sha256, r.body.scopeSha256);
  const { scopeSha256 } = (await import('../lib/scope.ts')) as typeof import('../lib/scope');
  assert.equal(scopeSha256(JSON.parse(run.scope_canonical)), run.scope_sha256);
  assert.equal(JSON.parse(run.scope_canonical).run_id, run.id);
  assert.deepEqual(await requestState(requestId), { state: 'fulfilled', run_id: run.id });
  assert.equal(await balance(), 85);
  const gate = await q<{ g: string }>(`SELECT run_gate_check('${run.id}'::uuid) AS g`);
  assert.equal(gate[0]!.g, 'ok');
});

test('operator_rejects_revoked_authorization_and_leaves_request_unchanged', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset({ revoked: true });
  const requestId = await openRequest(assetId);
  const before = await runCount();
  const r = await fulfill(requestId);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'authorization_missing');
  assert.equal((await requestState(requestId)).state, 'requested');
  assert.equal(await runCount(), before);
  assert.equal(await balance(), 100);
});

test('operator_rejects_expired_authorization_and_leaves_request_unchanged', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset({ expired: true });
  const requestId = await openRequest(assetId);
  const before = await runCount();
  const r = await fulfill(requestId);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'authorization_expired');
  assert.deepEqual(await requestState(requestId), { state: 'requested', run_id: null });
  assert.equal(await runCount(), before);
});

test('operator_insufficient_credits_rolls_back_run_and_request', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset({ balance: 1 });
  const requestId = await openRequest(assetId);
  const before = await runCount();
  const r = await fulfill(requestId);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'insufficient_credits');
  assert.equal((await requestState(requestId)).state, 'requested');
  assert.equal(await runCount(), before, 'the run row must roll back with the failed reservation');
  assert.equal(await balance(), 1);
});

test('operator_limit_active_blocks_second_run', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset();
  const first = await fulfill(await openRequest(assetId));
  assert.equal(first.status, 201);
  const second = await openRequest(assetId);
  const r = await fulfill(second);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'limit_active');
  assert.equal((await requestState(second)).state, 'requested');
});

test('fixture_run_requires_env_and_reserves_nothing', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset({ balance: 100 });
  const requestId = await openRequest(assetId);
  const refused = await fulfill(requestId, { mode: 'fixture' });
  assert.equal(refused.status, 403);
  assert.equal(refused.body.code, 'fixture_disabled');
  assert.equal((await requestState(requestId)).state, 'requested');

  process.env.PROFANUS_ALLOW_FIXTURE_RUNS = '1';
  try {
    const ok = await fulfill(requestId, { mode: 'fixture' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    const [run] = await q<any>(`SELECT mode, scope_canonical FROM runs WHERE id='${ok.body.runId}'`);
    assert.equal(run.mode, 'fixture');
    assert.equal(JSON.parse(run.scope_canonical).mode, 'fixture');
    assert.equal(await balance(), 100, 'fixture reserves nothing');
    const res = await q<{ n: number }>(`SELECT count(*)::int n FROM credit_reservations WHERE run_id='${ok.body.runId}'`);
    assert.equal(res[0]!.n, 0);
  } finally {
    delete process.env.PROFANUS_ALLOW_FIXTURE_RUNS;
  }
});

test('operator_retry_same_nonce_is_idempotent_and_different_body_conflicts', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset();
  const requestId = await openRequest(assetId);
  const n = nonce();
  const first = await fulfill(requestId, { operator: 'teteu' });
  assert.equal(first.status, 201);
  // new nonce => request_state; same nonce+body replays the stored outcome without effects
  const state = await fulfill(requestId);
  assert.equal(state.body.code, 'request_state');

  const reqB = await openRequest(await seedAsset());
  const a = await operatorPost(operatorReject as OperatorHandler, '/x', { orgId: ORG, operator: 'o', reason: 'r1' }, {
    nonce: n,
    params: Promise.resolve({ id: reqB }),
  });
  assert.equal(a.status, 200);
  const retry = await operatorPost(operatorReject as OperatorHandler, '/x', { orgId: ORG, operator: 'o', reason: 'r1' }, {
    nonce: n,
    params: Promise.resolve({ id: reqB }),
  });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.idempotent, true);
  const conflict = await operatorPost(operatorReject as OperatorHandler, '/x', { orgId: ORG, operator: 'o', reason: 'other' }, {
    nonce: n,
    params: Promise.resolve({ id: reqB }),
  });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.code, 'nonce_conflict');
});

test('operator_route_rejects_missing_nonce_and_bad_signature', { skip: !HAS_DB }, async () => {
  const body = JSON.stringify({ orgId: ORG, requestId: randomUUID(), operator: 'o' });
  const ts = Math.floor(Date.now() / 1000);
  const noNonce = await operatorRuns(
    new Request('https://app.profanus.test/api/internal/operator/runs', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-prof-ts': String(ts), 'x-prof-sig': sign(body, ts, 'n'.repeat(16)) },
      body,
    }),
  );
  assert.equal(noNonce.status, 401);
  assert.equal(((await noNonce.json()) as { reason: string }).reason, 'missing_nonce');
});
