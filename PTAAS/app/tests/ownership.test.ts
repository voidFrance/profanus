// F1 — portão de autorização no fluxo operado (docs/PLANO-AUTORIZACAO.md, contrato A4):
// POST /api/runs só abre um pedido (202); o portão vale na rota do operador, que cria o run.
// Corre: node --env-file=.env --test tests/ownership.test.ts   (a partir de app/)
// Mesmo regime de tests/credits.test.ts: role NOBYPASSRLS, todo toque em tabela de
// tenant via withTenant; sem DATABASE_URL, skip honesto. Assume 0004 + 0005 +
// policies + grants aplicados. Autentica por API key (Bearer dispensa CSRF:
// lib/csrf.ts:151) com chave nova por execução (rate limit é por keyId).
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { POST: runsPost } = (await import(
  '../app/api/runs/route.ts'
)) as typeof import('../app/api/runs/route');
const { POST: operatorRuns } = (await import(
  '../app/api/internal/operator/runs/route.ts'
)) as typeof import('../app/api/internal/operator/runs/route');
const { sign } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
const { generateApiKey } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');
const consent = (await import('../lib/consent.ts')) as typeof import('../lib/consent');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = '66666666-6666-4666-8666-666666666666';
const SLUG = 'org-autorizacao';
const DAY_MS = 24 * 60 * 60 * 1000;
const PREV_FLAG = process.env.PROFANUS_REQUIRE_AUTHORIZATION;
const PREV_HMAC = process.env.PROFANUS_HMAC;
const PREV_APPROVAL = process.env.PROFANUS_RUN_APPROVAL;
const SECRET = 'ownership-hmac-secret-32-bytes-ok!';

let apiToken = '';

/** Primeira linha de um result, com falha clara quando não há nenhuma. */
function firstRow(res: { rows: unknown[] }): any {
  assert.ok(res.rows.length > 0, 'esperava ao menos uma linha');
  return res.rows[0];
}

async function balanceOf(): Promise<number> {
  const rows = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${ORG}::uuid`),
  );
  return firstRow(rows).balance;
}

async function runsFor(assetId: string): Promise<Array<{ id: string; authorization_id: string | null }>> {
  const rows = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT id, authorization_id FROM runs WHERE asset_id = ${assetId}::uuid`),
  );
  return rows.rows as Array<{ id: string; authorization_id: string | null }>;
}

type Ownership = 'none' | 'expired' | 'valid';
type Auth = 'valid' | 'none' | 'revoked';

/** Ativo com posse no estado pedido + autorização vigente, nenhuma, ou revogada. */
async function seedAsset(
  value: string,
  ownership: Ownership,
  authorization: Auth = 'valid',
): Promise<{ assetId: string; authorizationId: string | null }> {
  const now = Date.now();
  const proven = ownership !== 'none';
  const verifiedAt = proven ? new Date(now - (ownership === 'expired' ? 8 : 1) * DAY_MS).toISOString() : null;
  const expiresAt = proven ? new Date(now + (ownership === 'expired' ? -1 : 6) * DAY_MS).toISOString() : null;
  const channel = proven ? 'dns_txt' : null;
  const evidence = proven ? JSON.stringify({ fixture: 'tests/ownership.test.ts' }) : null;
  const ip = proven ? '203.0.113.10' : null;

  return withTenant(ORG, async (tx) => {
    const asset = await tx.execute(sql`
      INSERT INTO assets (org_id, kind, value, verify_token, verified_at, verified_channel,
                          verified_evidence, verified_ip, verification_expires_at)
      VALUES (${ORG}::uuid, 'domain', ${value}, 't', ${verifiedAt}::timestamptz, ${channel},
              ${evidence}::jsonb, ${ip}::inet, ${expiresAt}::timestamptz)
      RETURNING id`);
    const assetId = firstRow(asset).id as string;
    if (authorization === 'none') return { assetId, authorizationId: null };
    const auth =
      authorization === 'revoked'
        ? await tx.execute(sql`
            INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_doc,
                                        signed_by_email, pdf_sha256, window_from, window_to, max_rps,
                                        methods, exclusions, revoked_at)
            VALUES (${ORG}::uuid, ${assetId}::uuid, 'Responsavel Teste', 'Diretor de TI', '00000000000191',
                    'ti@autorizacao.example', ${'a'.repeat(64)}, now() - interval '1 hour',
                    now() + interval '30 days', 5, ARRAY['xss','sqli'], ARRAY['dos','social'], now())
            RETURNING id`)
        : await tx.execute(sql`
            INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_doc,
                                        signed_by_email, pdf_sha256, window_from, window_to, max_rps,
                                        methods, exclusions)
            VALUES (${ORG}::uuid, ${assetId}::uuid, 'Responsavel Teste', 'Diretor de TI', '00000000000191',
                    'ti@autorizacao.example', ${'a'.repeat(64)}, now() - interval '1 hour',
                    now() + interval '30 days', 5, ARRAY['xss','sqli'], ARRAY['dos','social'])
            RETURNING id`);
    return { assetId, authorizationId: firstRow(auth).id as string };
  });
}

/**
 * Um usuário da org aceita as versões correntes; a chave sem dono herda o
 * aceite da org. Idempotente: consents é só-inserção e a fixture reaproveita.
 */
let consentUser: string | null = null;
async function seedOrgConsent(): Promise<void> {
  if (consentUser) return;
  const versions = {
    terms: (await consent.currentTerms('terms')).version,
    privacy: (await consent.currentTerms('privacy')).version,
  };
  consentUser = await withTenant(ORG, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role)
      VALUES (${ORG}::uuid, 'aceite@autorizacao.example', 'x', 'owner') RETURNING id`);
    const id = firstRow(res).id as string;
    await consent.recordConsents(tx, { userId: id, orgId: ORG, ip: '203.0.113.20', ua: 'fixture', versions });
    return id;
  });
}

/** Chave sem dono à parte: o limite de runs é por chave, e a fixture compartilhada já o usa inteiro. */
async function extraKey(): Promise<string> {
  const key = generateApiKey();
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO api_keys (org_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, 'ownership-consent', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`),
  );
  return key.token;
}

async function requestState(requestId: string): Promise<{ state: string; run_id: string | null }> {
  const rows = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT state, run_id FROM run_requests WHERE id = ${requestId}::uuid`),
  );
  return firstRow(rows);
}

/** Passo do cliente: abre o pedido. Deve dar 202 e nunca gravar run nem reservar créditos. */
async function requestRun(assetId: string, token = apiToken): Promise<string> {
  const before = await balanceOf();
  const res = await runsPost(
    new Request('https://app.profanus.test/api/runs', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ assetId, profile: 'quick' }),
    }),
  );
  const body = (await res.json()) as Record<string, any>;
  assert.equal(res.status, 202, JSON.stringify(body));
  assert.equal(body.state, 'requested');
  assert.deepEqual(await runsFor(assetId), [], 'pedido do cliente não cria run');
  assert.equal(await balanceOf(), before, 'pedido do cliente não reserva créditos');
  return body.requestId as string;
}

let seq = 0;

/** Passo do operador: rota interna assinada por HMAC, que aplica o portão e cria o run. */
async function fulfill(
  requestId: string,
): Promise<{ status: number; body: Record<string, any> }> {
  const body = JSON.stringify({ orgId: ORG, requestId, operator: 'teteu' });
  const nonce = `own-${process.pid}-${Date.now()}-${++seq}-${randomUUID().slice(0, 8)}`;
  const ts = Math.floor(Date.now() / 1000);
  const res = await operatorRuns(
    new Request('https://app.profanus.test/api/internal/operator/runs', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-prof-ts': String(ts),
        'x-prof-nonce': nonce,
        'x-prof-sig': sign(body, ts, nonce),
      },
      body,
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

/** Recusa do operador: mesmo código, pedido intacto, sem run, sem reserva. */
async function assertRefused(
  assetId: string,
  requestId: string,
  balanceBefore: number,
  code: string,
  res: { status: number; body: Record<string, any> },
): Promise<void> {
  assert.equal(res.status, 409, JSON.stringify(res.body));
  assert.equal(res.body.code, code);
  assert.deepEqual(await requestState(requestId), { state: 'requested', run_id: null });
  assert.deepEqual(await runsFor(assetId), [], 'recusa não pode deixar run gravado');
  assert.equal(await balanceOf(), balanceBefore, 'recusa não pode debitar créditos');
}

test.before(async () => {
  if (!HAS_DB) return;
  // Sem a variável: o portão tem de valer por DEFAULT. Se o padrão voltar a
  // ser "desligado", os três testes abaixo falham — que é exatamente o ponto.
  delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  process.env.PROFANUS_HMAC = SECRET;
  process.env.PROFANUS_RUN_APPROVAL = 'operator';
  // Org global (sem RLS); a cascata limpa assets, runs, authorizations, api_keys, carteira.
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Autorizacao', '${SLUG}')`,
  );
  await pool.query(
    `INSERT INTO credit_costs (key, credits, note) VALUES ('run.quick', 5, 'teste')
     ON CONFLICT (key) DO UPDATE SET credits = 5`,
  );
  const key = generateApiKey();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG}::uuid, 100)`);
    await tx.execute(sql`
      INSERT INTO api_keys (org_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, 'ownership-test', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`);
  });
  apiToken = key.token;
});

test('rejects_run_without_consent_before_checking_ownership', { skip: !HAS_DB }, async () => {
  // Posse provada e nenhuma autorização legada: sem aceite da org, recusa no primeiro portão.
  const { assetId } = await seedAsset('sem-aceite.autorizacao.example', 'valid', 'none');
  const requestId = await requestRun(assetId, await extraKey());
  const before = await balanceOf();

  const res = await fulfill(requestId);

  await assertRefused(assetId, requestId, before, 'consent_required', res);
  assert.equal(res.body.acceptAt, '/termos');
});

test('rejects_run_when_ownership_unproven', { skip: !HAS_DB }, async () => {
  const { assetId } = await seedAsset('sem-posse.autorizacao.example', 'none');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();

  await assertRefused(assetId, requestId, before, 'ownership_unproven', await fulfill(requestId));
});

test('rejects_run_when_ownership_expired', { skip: !HAS_DB }, async () => {
  const { assetId } = await seedAsset('posse-vencida.autorizacao.example', 'expired');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();

  const res = await fulfill(requestId);

  await assertRefused(assetId, requestId, before, 'ownership_unproven', res);
  assert.equal(res.body.reason, 'expired');
});

test('creates_run_when_ownership_and_authorization_valid', { skip: !HAS_DB }, async () => {
  const { assetId, authorizationId } = await seedAsset('valido.autorizacao.example', 'valid');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();

  const { status, body } = await fulfill(requestId);

  assert.equal(status, 201, JSON.stringify(body));
  assert.match(String(body.runId ?? ''), /^[0-9a-f-]{36}$/i);
  const rows = await runsFor(assetId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.id, body.runId);
  assert.equal(rows[0]!.authorization_id, authorizationId, 'run tem de apontar a autorização vigente');
  assert.deepEqual(await requestState(requestId), { state: 'fulfilled', run_id: body.runId });
  assert.equal(await balanceOf(), before - 5);
});

test('proven_ownership_alone_is_authorization_missing', { skip: !HAS_DB }, async () => {
  // Desde a 0009 a prova de posse não cria autorização: quem tem poderes declara.
  await seedOrgConsent();
  const { assetId, authorizationId } = await seedAsset('sem-contrato.autorizacao.example', 'valid', 'none');
  assert.equal(authorizationId, null, 'fixture não deve ter autorização prévia');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();

  const res = await fulfill(requestId);

  await assertRefused(assetId, requestId, before, 'authorization_missing', res);
  assert.equal(res.body.declareAt, `/api/assets/${assetId}/authorization`);
});

test('rejects_when_authorization_was_revoked', { skip: !HAS_DB }, async () => {
  // Revogada a autorização, o portão volta a recusar: a prova não a ressuscita.
  await seedOrgConsent();
  const { assetId } = await seedAsset('revogada.autorizacao.example', 'valid', 'revoked');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();

  await assertRefused(assetId, requestId, before, 'authorization_missing', await fulfill(requestId));
});

test('operator_gate_ignores_require_authorization_flag', { skip: !HAS_DB }, async () => {
  // Antes: PROFANUS_REQUIRE_AUTHORIZATION=0 desligava o portão. Na rota do operador
  // assertRunAuthorized é incondicional; o flag não pode abrir run para ativo sem posse.
  const { assetId } = await seedAsset('sem-posse-bypass.autorizacao.example', 'none');
  const requestId = await requestRun(assetId);
  const before = await balanceOf();
  process.env.PROFANUS_REQUIRE_AUTHORIZATION = '0';
  try {
    await assertRefused(assetId, requestId, before, 'ownership_unproven', await fulfill(requestId));
  } finally {
    delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  }
});

test.after(async () => {
  if (PREV_FLAG === undefined) delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  else process.env.PROFANUS_REQUIRE_AUTHORIZATION = PREV_FLAG;
  if (PREV_HMAC === undefined) delete process.env.PROFANUS_HMAC;
  else process.env.PROFANUS_HMAC = PREV_HMAC;
  if (PREV_APPROVAL === undefined) delete process.env.PROFANUS_RUN_APPROVAL;
  else process.env.PROFANUS_RUN_APPROVAL = PREV_APPROVAL;
  await pool.end();
});
