// F1 — portão de autorização em POST /api/runs (docs/PLANO-AUTORIZACAO.md).
// Corre: node --env-file=.env --test tests/ownership.test.ts   (a partir de app/)
// Mesmo regime de tests/credits.test.ts: role NOBYPASSRLS, todo toque em tabela de
// tenant via withTenant; sem DATABASE_URL, skip honesto. Assume 0004 + 0005 +
// policies + grants aplicados. Autentica por API key (Bearer dispensa CSRF:
// lib/csrf.ts:151) com chave nova por execução (rate limit é por keyId).
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { POST: runsPost } = (await import(
  '../app/api/runs/route.ts'
)) as typeof import('../app/api/runs/route');
const { generateApiKey } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');
const consent = (await import('../lib/consent.ts')) as typeof import('../lib/consent');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = '66666666-6666-4666-8666-666666666666';
const SLUG = 'org-autorizacao';
const DAY_MS = 24 * 60 * 60 * 1000;
const PREV_FLAG = process.env.PROFANUS_REQUIRE_AUTHORIZATION;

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

async function postRun(
  assetId: string,
  token = apiToken,
): Promise<{ status: number; body: Record<string, any> }> {
  const res = await runsPost(
    new Request('https://app.profanus.test/api/runs', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ assetId, profile: 'quick' }),
    }),
  );
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

test.before(async () => {
  if (!HAS_DB) return;
  // Sem a variável: o portão tem de valer por DEFAULT. Se o padrão voltar a
  // ser "desligado", os três testes abaixo falham — que é exatamente o ponto.
  delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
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
  const before = await balanceOf();

  const { status, body } = await postRun(assetId, await extraKey());

  assert.equal(status, 409);
  assert.equal(body.code, 'consent_required');
  assert.equal(body.acceptAt, '/termos');
  assert.deepEqual(await runsFor(assetId), []);
  assert.equal(await balanceOf(), before);
});

test('rejects_run_when_ownership_unproven', { skip: !HAS_DB }, async () => {
  const { assetId } = await seedAsset('sem-posse.autorizacao.example', 'none');
  const before = await balanceOf();

  const { status, body } = await postRun(assetId);

  assert.equal(status, 409);
  assert.equal(body.code, 'ownership_unproven');
  assert.deepEqual(await runsFor(assetId), [], 'recusa não pode deixar run gravado');
  assert.equal(await balanceOf(), before, 'recusa não pode debitar créditos');
});

test('rejects_run_when_ownership_expired', { skip: !HAS_DB }, async () => {
  const { assetId } = await seedAsset('posse-vencida.autorizacao.example', 'expired');
  const before = await balanceOf();

  const { status, body } = await postRun(assetId);

  assert.equal(status, 409);
  assert.equal(body.code, 'ownership_unproven');
  assert.equal(body.reason, 'expired');
  assert.deepEqual(await runsFor(assetId), []);
  assert.equal(await balanceOf(), before);
});

test('creates_run_when_ownership_and_authorization_valid', { skip: !HAS_DB }, async () => {
  const { assetId, authorizationId } = await seedAsset('valido.autorizacao.example', 'valid');
  const before = await balanceOf();

  const { status, body } = await postRun(assetId);

  assert.equal(status, 201, JSON.stringify(body));
  assert.match(String(body.run?.id ?? ''), /^[0-9a-f-]{36}$/i);
  const rows = await runsFor(assetId);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.authorization_id, authorizationId, 'run tem de apontar a autorização vigente');
  assert.equal(await balanceOf(), before - 5);
});

test('proven_ownership_alone_is_authorization_missing', { skip: !HAS_DB }, async () => {
  // Desde a 0009 a prova de posse não cria autorização: quem tem poderes declara.
  await seedOrgConsent();
  const { assetId, authorizationId } = await seedAsset('sem-contrato.autorizacao.example', 'valid', 'none');
  assert.equal(authorizationId, null, 'fixture não deve ter autorização prévia');
  const before = await balanceOf();

  const { status, body } = await postRun(assetId);

  assert.equal(status, 409, JSON.stringify(body));
  assert.equal(body.code, 'authorization_missing');
  assert.equal(body.declareAt, `/api/assets/${assetId}/authorization`);
  assert.deepEqual(await runsFor(assetId), []);
  assert.equal(await balanceOf(), before);
});

test('rejects_when_authorization_was_revoked', { skip: !HAS_DB }, async () => {
  // Revogada a autorização, o portão volta a recusar: a prova não a ressuscita.
  await seedOrgConsent();
  const { assetId } = await seedAsset('revogada.autorizacao.example', 'valid', 'revoked');

  const { status, body } = await postRun(assetId);

  assert.equal(status, 409);
  assert.equal(body.code, 'authorization_missing');
});

test('bypass_only_when_explicitly_disabled', { skip: !HAS_DB }, async () => {
  const { assetId } = await seedAsset('sem-posse-bypass.autorizacao.example', 'none');
  const before = await balanceOf();
  process.env.PROFANUS_REQUIRE_AUTHORIZATION = '0';
  try {
    const { status, body } = await postRun(assetId);
    assert.equal(status, 201, JSON.stringify(body));
    const rows = await runsFor(assetId);
    assert.equal(rows.length, 1);
    assert.equal(rows[0]!.authorization_id, null, 'sem portão o run não aponta autorização');
    assert.equal(await balanceOf(), before - 5);
  } finally {
    delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  }
});

test.after(async () => {
  if (PREV_FLAG === undefined) delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  else process.env.PROFANUS_REQUIRE_AUTHORIZATION = PREV_FLAG;
  await pool.end();
});
