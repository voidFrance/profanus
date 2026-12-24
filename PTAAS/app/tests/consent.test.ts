// 0009 — aceite dos Termos/Privacidade, declaração de autorização e carta.
// Corre: node --env-file=.env --test tests/consent.test.ts   (a partir de app/)
// Mesmo regime de tests/ownership.test.ts: role NOBYPASSRLS, tabela de tenant só
// via withTenant; sem DATABASE_URL, skip honesto. Assume 0009 aplicada.
import { register } from 'node:module';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const consent = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
const letter = (await import('../lib/authorization-letter.ts')) as typeof import('../lib/authorization-letter');
const { POST: registerPost } = (await import(
  '../app/api/auth/register/route.ts'
)) as typeof import('../app/api/auth/register/route');
const helpers = (await import('./registration-helper.ts')) as typeof import('./registration-helper');
helpers.disableOutboundMail();
const { POST: consentsPost } = (await import(
  '../app/api/consents/route.ts'
)) as typeof import('../app/api/consents/route');
const { POST: declarePost } = (await import(
  '../app/api/assets/[id]/authorization/route.ts'
)) as typeof import('../app/api/assets/[id]/authorization/route');
const { GET: letterGet } = (await import(
  '../app/api/assets/[id]/authorization-letter/route.ts'
)) as typeof import('../app/api/assets/[id]/authorization-letter/route');
const { POST: runsPost } = (await import(
  '../app/api/runs/route.ts'
)) as typeof import('../app/api/runs/route');
const { POST: operatorRuns } = (await import(
  '../app/api/internal/operator/runs/route.ts'
)) as typeof import('../app/api/internal/operator/runs/route');
const { sign } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
const { createSession, generateApiKey, SESSION_COOKIE_NAME } = (await import(
  '../lib/auth.ts'
)) as typeof import('../lib/auth');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SLUG = 'org-aceite';
const REGISTER_ORG_PREFIX = 'Aceite Registro';
const RUN = randomUUID().slice(0, 8);
const CSRF = 'csrf-aceite-teste-0123456789';
const DAY_MS = 24 * 60 * 60 * 1000;
const PREV_FLAG = process.env.PROFANUS_REQUIRE_AUTHORIZATION;
const PREV_HMAC = process.env.PROFANUS_HMAC;
const SECRET = 'consent-hmac-secret-32-bytes-okay!';

let versions = { terms: '', privacy: '' };
let userId = '';
let cookie = '';
let apiToken = '';

function firstRow(res: { rows: unknown[] }): any {
  assert.ok(res.rows.length > 0, 'esperava ao menos uma linha');
  return res.rows[0];
}

/** IP único por pedido: o rate limit por IP não vaza entre testes nem execuções. */
let ipSeq = 0;
function nextIp(): string {
  ipSeq += 1;
  return `198.51.100.${ipSeq}`;
}

function sessionRequest(url: string, body: unknown, ip = nextIp()): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      cookie: `${cookie}; __Host-csrf=${CSRF}`,
      'x-csrf-token': CSRF,
      'content-type': 'application/json',
      'user-agent': 'consent-test/1',
      'x-real-ip': ip,
    },
    body: JSON.stringify(body),
  });
}

async function json(res: Response): Promise<{ status: number; body: Record<string, any> }> {
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

async function seedAsset(value: string, opts: { proven?: boolean; legacyAuth?: boolean } = {}): Promise<string> {
  const proven = opts.proven ?? true;
  return withTenant(ORG, async (tx) => {
    const asset = await tx.execute(sql`
      INSERT INTO assets (org_id, kind, value, verify_token, verified_at, verified_channel,
                          verified_evidence, verified_ip, verification_expires_at)
      VALUES (${ORG}::uuid, 'domain', ${value}, 't',
              ${proven ? new Date(Date.now() - DAY_MS).toISOString() : null}::timestamptz,
              ${proven ? 'dns_txt' : null}, ${proven ? '{"fixture":"consent"}' : null}::jsonb,
              ${proven ? '203.0.113.20' : null}::inet,
              ${proven ? new Date(Date.now() + 6 * DAY_MS).toISOString() : null}::timestamptz)
      RETURNING id`);
    const assetId = firstRow(asset).id as string;
    if (opts.legacyAuth) {
      // Autorização anterior à 0009: terms_version NULL.
      await tx.execute(sql`
        INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_doc,
                                    signed_by_email, pdf_sha256, window_from, window_to, max_rps,
                                    methods, exclusions)
        VALUES (${ORG}::uuid, ${assetId}::uuid, 'Legado', 'Diretor de TI', '00000000000191',
                'legado@aceite.example', ${'a'.repeat(64)}, now() - interval '1 hour',
                now() + interval '30 days', 5, ARRAY['xss'], ARRAY[]::text[])`);
    }
    return assetId;
  });
}

/** Usuário novo, sem aceite: consents é só-acréscimo, então troca-se o dono, não as linhas. */
async function freshUser(): Promise<void> {
  userId = await withTenant(ORG, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role)
      VALUES (${ORG}::uuid, ${`dono-${randomUUID().slice(0, 8)}@aceite.test`}, 'x', 'owner') RETURNING id`);
    return firstRow(res).id as string;
  });
  cookie = `${SESSION_COOKIE_NAME}=${(await createSession(userId)).token}`;
}

async function grantConsent(): Promise<void> {
  await withTenant(ORG, (tx) =>
    consent.recordConsents(tx, { userId, orgId: ORG, ip: '203.0.113.5', ua: 'fixture', versions }),
  );
}

function declareBody(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    declaredPowers: true,
    notifiedProvider: false,
    methods: ['xss', 'sqli'],
    maxRps: 5,
    windowFrom: new Date(Date.now() - 60_000).toISOString(),
    windowTo: new Date(Date.now() + 30 * DAY_MS).toISOString(),
    exclusions: ['/admin'],
    ...overrides,
  };
}

async function declare(assetId: string, body: Record<string, unknown>) {
  return json(
    await declarePost(sessionRequest(`https://app.profanus.test/api/assets/${assetId}/authorization`, body), {
      params: Promise.resolve({ id: assetId }),
    }),
  );
}

/** Chave do usuário corrente: o portão exige o aceite DELE, não o da org. */
async function ownedKey(): Promise<string> {
  const key = generateApiKey();
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO api_keys (org_id, user_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, ${userId}::uuid, 'consent-owned', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`),
  );
  return key.token;
}

const runsOf = async (assetId: string): Promise<Array<{ id: string }>> =>
  (
    await withTenant(ORG, (tx) => tx.execute(sql`SELECT id FROM runs WHERE asset_id = ${assetId}::uuid`))
  ).rows as Array<{ id: string }>;

async function requestState(requestId: string): Promise<{ state: string; run_id: string | null }> {
  return firstRow(
    await withTenant(ORG, (tx) =>
      tx.execute(sql`SELECT state, run_id FROM run_requests WHERE id = ${requestId}::uuid`),
    ),
  );
}

/** Passo do cliente: em modo operator, POST /api/runs só abre o pedido (202) e nunca grava run. */
async function requestRun(assetId: string, token = apiToken): Promise<string> {
  const prevApproval = process.env.PROFANUS_RUN_APPROVAL;
  process.env.PROFANUS_RUN_APPROVAL = 'operator';
  try {
    const { status, body } = await json(
      await runsPost(
        new Request('https://app.profanus.test/api/runs', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ assetId, profile: 'quick' }),
        }),
      ),
    );
    assert.equal(status, 202, JSON.stringify(body));
    assert.equal(body.state, 'requested');
    assert.deepEqual(await runsOf(assetId), [], 'pedido do cliente não cria run');
    return body.requestId as string;
  } finally {
    if (prevApproval === undefined) delete process.env.PROFANUS_RUN_APPROVAL;
    else process.env.PROFANUS_RUN_APPROVAL = prevApproval;
  }
}

let opSeq = 0;

/** Passo do operador: rota interna assinada por HMAC que aplica o portão e cria o run. */
async function fulfill(requestId: string) {
  // Limite de runs ativos é por org; cada teste parte de uma org sem runs.
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`DELETE FROM run_requests WHERE org_id = ${ORG}::uuid AND run_id IS NOT NULL`);
    await tx.execute(sql`DELETE FROM runs WHERE org_id = ${ORG}::uuid`);
  });
  const body = JSON.stringify({ orgId: ORG, requestId, operator: 'teteu' });
  const nonce = `cons-${process.pid}-${Date.now()}-${++opSeq}-${randomUUID().slice(0, 8)}`;
  const ts = Math.floor(Date.now() / 1000);
  return json(
    await operatorRuns(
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
    ),
  );
}

test.before(async () => {
  if (!HAS_DB) return;
  delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  process.env.PROFANUS_HMAC = SECRET;
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}' OR name LIKE '${REGISTER_ORG_PREFIX}%'`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Aceite', '${SLUG}')`);
  await pool.query(
    `INSERT INTO credit_costs (key, credits, note) VALUES ('run.quick', 5, 'teste')
     ON CONFLICT (key) DO UPDATE SET credits = 5`,
  );
  versions = {
    terms: (await consent.currentTerms('terms')).version,
    privacy: (await consent.currentTerms('privacy')).version,
  };
  const key = generateApiKey();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG}::uuid, 100)`);
    // Chave sem dono: o aceite vale pela org (hasCurrentConsent(tx, null)).
    await tx.execute(sql`
      INSERT INTO api_keys (org_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, 'consent-test', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`);
  });
  apiToken = key.token;
  await freshUser();
});

// --- textos publicados ------------------------------------------------------

test('published_text_matches_db_hash', { skip: !HAS_DB }, async () => {
  for (const kind of consent.LEGAL_KINDS) {
    const current = await consent.currentTerms(kind);
    const raw = await readFile(consent.legalFilePath(kind, current.version));
    assert.equal(consent.sha256Hex(raw), current.bodySha256, `${kind}: arquivo editado sem publicar versão nova`);
    const doc = await consent.legalDocument(kind);
    assert.equal(doc.version, current.version, 'a página mostra a versão corrente');
    assert.ok(doc.body.includes(`Versão ${current.version}`), `${kind}: o texto declara a própria versão`);
  }
});

// --- cadastro ---------------------------------------------------------------

function registerRequest(body: Record<string, unknown>, ip = nextIp()): Request {
  return new Request('https://app.profanus.test/api/auth/register', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://app.profanus.test',
      'user-agent': 'consent-test/1',
      'x-real-ip': ip,
    },
    body: JSON.stringify(body),
  });
}

function registerBody(suffix: string, extra: Record<string, unknown>): Record<string, unknown> {
  return {
    email: `novo-${RUN}-${suffix}@aceite.test`,
    password: 'Senha-Forte-123',
    orgName: `${REGISTER_ORG_PREFIX} ${RUN} ${suffix}`,
    ...extra,
  };
}

test('register_records_both_consents_with_ip', { skip: !HAS_DB }, async () => {
  const ip = nextIp();
  const payload = registerBody('ok', {
    acceptedTerms: versions.terms,
    acceptedPrivacy: versions.privacy,
  });
  const { status, body } = await json(await registerPost(registerRequest(payload, ip)));
  assert.equal(status, 202, JSON.stringify(body));
  assert.deepEqual(body, { ok: true });

  const { orgId, userId } = await helpers.completeRegistrationForTest(String(payload.email));
  const rows = await withTenant(orgId, (tx) =>
    tx.execute(sql`SELECT kind, version, host(ip) AS ip, user_agent FROM consents
                   WHERE user_id = ${userId}::uuid ORDER BY kind`),
  );
  assert.deepEqual(rows.rows, [
    { kind: 'privacy', version: versions.privacy, ip, user_agent: 'consent-test/1' },
    { kind: 'terms', version: versions.terms, ip, user_agent: 'consent-test/1' },
  ]);

  const { db } = await import('../db/client.ts');
  const { orgs } = await import('../db/schema.ts');
  const { eq } = await import('drizzle-orm');
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await helpers.clearPendingRegistration(String(payload.email));
});

test('register_rejects_stale_terms_version_naming_field', { skip: !HAS_DB }, async () => {
  const { status, body } = await json(
    await registerPost(
      registerRequest(registerBody('velho', { acceptedTerms: '2000-01-01', acceptedPrivacy: versions.privacy })),
    ),
  );
  assert.equal(status, 422);
  assert.equal(body.code, 'validation_failed');
  assert.equal(body.field, 'acceptedTerms');
});

test('register_rejects_missing_privacy_version', { skip: !HAS_DB }, async () => {
  const { status, body } = await json(
    await registerPost(registerRequest(registerBody('sem', { acceptedTerms: versions.terms }))),
  );
  assert.equal(status, 422);
  assert.equal(body.field, 'acceptedPrivacy');
  const left = await pool.query(`SELECT 1 FROM orgs WHERE name = $1`, [`${REGISTER_ORG_PREFIX} ${RUN} sem`]);
  assert.equal(left.rowCount, 0, 'recusa do aceite não cria org');
});

// --- aceite pelo console ----------------------------------------------------

test('consents_endpoint_accepts_current_versions', { skip: !HAS_DB }, async () => {
  await freshUser();
  assert.equal(await withTenant(ORG, (tx) => consent.hasCurrentConsent(tx, userId)), false);
  const { status, body } = await json(
    await consentsPost(
      sessionRequest('https://app.profanus.test/api/consents', {
        acceptedTerms: versions.terms,
        acceptedPrivacy: versions.privacy,
      }),
    ),
  );
  assert.equal(status, 201, JSON.stringify(body));
  assert.equal(await withTenant(ORG, (tx) => consent.hasCurrentConsent(tx, userId)), true);
});

test('consents_endpoint_rejects_stale_version', { skip: !HAS_DB }, async () => {
  const { status, body } = await json(
    await consentsPost(
      sessionRequest('https://app.profanus.test/api/consents', {
        acceptedTerms: versions.terms,
        acceptedPrivacy: '2000-01-01',
      }),
    ),
  );
  assert.equal(status, 422);
  assert.equal(body.field, 'acceptedPrivacy');
  assert.equal(body.expected, versions.privacy);
});

test('consents_endpoint_refuses_api_key', { skip: !HAS_DB }, async () => {
  const res = await consentsPost(
    new Request('https://app.profanus.test/api/consents', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiToken}`,
        cookie: `__Host-csrf=${CSRF}`,
        'x-csrf-token': CSRF,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ acceptedTerms: versions.terms, acceptedPrivacy: versions.privacy }),
    }),
  );
  assert.equal(res.status, 403);
});

test('record_consents_is_idempotent_and_keeps_original_row', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const first = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT id, accepted_at, host(ip) AS ip FROM consents WHERE user_id = ${userId}::uuid ORDER BY kind`),
  );
  await withTenant(ORG, (tx) =>
    consent.recordConsents(tx, { userId, orgId: ORG, ip: '192.0.2.99', ua: 'outra', versions }),
  );
  const second = await withTenant(ORG, (tx) =>
    tx.execute(sql`SELECT id, accepted_at, host(ip) AS ip FROM consents WHERE user_id = ${userId}::uuid ORDER BY kind`),
  );
  assert.equal(first.rows.length, 2);
  assert.deepEqual(second.rows, first.rows, 'repetir o aceite não muda instante nem IP');
});

// --- carência (T8) ----------------------------------------------------------

test('grandfathered_run_passes_without_consent', { skip: !HAS_DB }, async () => {
  await freshUser();
  const assetId = await seedAsset(`legado-${RUN}.aceite.example`, { legacyAuth: true });
  assert.equal(await withTenant(ORG, (tx) => consent.consentGrandfathered(tx, assetId)), true);
  const requestId = await requestRun(assetId, await ownedKey());
  const { status, body } = await fulfill(requestId);
  assert.equal(status, 201, JSON.stringify(body));
  assert.deepEqual(await requestState(requestId), { state: 'fulfilled', run_id: body.runId });
  assert.deepEqual(await runsOf(assetId), [{ id: body.runId }]);
});

test('run_without_consent_or_legacy_authorization_is_consent_required', { skip: !HAS_DB }, async () => {
  await freshUser();
  const assetId = await seedAsset(`sem-aceite-${RUN}.aceite.example`);
  assert.equal(await withTenant(ORG, (tx) => consent.consentGrandfathered(tx, assetId)), false);
  const requestId = await requestRun(assetId, await ownedKey());
  const { status, body } = await fulfill(requestId);
  assert.equal(status, 409, JSON.stringify(body));
  assert.equal(body.code, 'consent_required');
  assert.deepEqual(await requestState(requestId), { state: 'requested', run_id: null });
  assert.deepEqual(await runsOf(assetId), [], 'recusa não pode deixar run gravado');
});

// --- declaração de autorização (T5) -----------------------------------------

test('declare_without_declared_powers_is_authorization_missing', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const assetId = await seedAsset(`sem-poderes-${RUN}.aceite.example`);
  const { status, body } = await declare(assetId, declareBody({ declaredPowers: undefined }));
  assert.equal(status, 409);
  assert.equal(body.code, 'authorization_missing');
  assert.equal(body.field, 'declaredPowers');
});

test('declare_without_consent_is_consent_required', { skip: !HAS_DB }, async () => {
  await freshUser();
  const assetId = await seedAsset(`declara-sem-aceite-${RUN}.aceite.example`);
  const { status, body } = await declare(assetId, declareBody());
  assert.equal(status, 409);
  assert.equal(body.code, 'consent_required');
});

test('declare_without_ownership_is_ownership_unproven', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const assetId = await seedAsset(`declara-sem-posse-${RUN}.aceite.example`, { proven: false });
  const { status, body } = await declare(assetId, declareBody());
  assert.equal(status, 409);
  assert.equal(body.code, 'ownership_unproven');
});

test('declare_rejects_window_ending_before_start', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const assetId = await seedAsset(`janela-${RUN}.aceite.example`);
  const { status, body } = await declare(
    assetId,
    declareBody({ windowFrom: new Date(Date.now() + DAY_MS).toISOString(), windowTo: new Date().toISOString() }),
  );
  assert.equal(status, 400);
  assert.equal(body.field, 'windowTo');
});

test('declare_by_api_key_is_forbidden', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset(`declara-chave-${RUN}.aceite.example`);
  const res = await declarePost(
    new Request(`https://app.profanus.test/api/assets/${assetId}/authorization`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${apiToken}`,
        cookie: `__Host-csrf=${CSRF}`,
        'x-csrf-token': CSRF,
        'content-type': 'application/json',
      },
      body: JSON.stringify(declareBody()),
    }),
    { params: Promise.resolve({ id: assetId }) },
  );
  assert.equal(res.status, 403);
});

test('declare_records_acceptance_revokes_previous_and_unlocks_run', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const assetId = await seedAsset(`declara-ok-${RUN}.aceite.example`, { legacyAuth: true });
  const { status, body } = await declare(assetId, declareBody({ notifiedProvider: true }));
  assert.equal(status, 201, JSON.stringify(body));
  assert.equal(body.authorization.termsVersion, versions.terms);
  assert.equal(body.revoked.length, 1, 'a autorização legada é revogada');

  const row = firstRow(
    await withTenant(ORG, (tx) =>
      tx.execute(sql`SELECT terms_version, accepted_at, host(accepted_ip) AS ip, accepted_ua,
                            declared_powers, notified_provider, signed_by_doc, pdf_sha256
                     FROM authorizations WHERE id = ${body.authorization.id}::uuid`),
    ),
  );
  assert.equal(row.terms_version, versions.terms);
  assert.ok(row.accepted_at);
  assert.match(String(row.ip), /^198\.51\.100\./);
  assert.equal(row.accepted_ua, 'consent-test/1');
  assert.equal(row.declared_powers, true);
  assert.equal(row.notified_provider, true);
  assert.equal(row.signed_by_doc, null, 'console não pede CPF/CNPJ');
  assert.equal(row.pdf_sha256, body.authorization.letterSha256);
  assert.notEqual(row.pdf_sha256, '0'.repeat(64));

  // A carência acabou para este ativo; o aceite segura o run.
  assert.equal(await withTenant(ORG, (tx) => consent.consentGrandfathered(tx, assetId)), false);
  const requestId = await requestRun(assetId);
  const run = await fulfill(requestId);
  assert.equal(run.status, 201, JSON.stringify(run.body));
  assert.deepEqual(await requestState(requestId), { state: 'fulfilled', run_id: run.body.runId });
});

// --- carta (T7) -------------------------------------------------------------

test('letter_carries_scope_version_and_hash_of_content', { skip: !HAS_DB }, async () => {
  await freshUser();
  await grantConsent();
  const assetId = await seedAsset(`carta-${RUN}.aceite.example`);
  const declared = await declare(assetId, declareBody({ methods: ['xss', 'ssrf'], exclusions: ['/pagamentos'] }));
  assert.equal(declared.status, 201, JSON.stringify(declared.body));

  const res = await letterGet(
    new Request(`https://app.profanus.test/api/assets/${assetId}/authorization-letter`, {
      headers: { authorization: `Bearer ${apiToken}` },
    }),
    { params: Promise.resolve({ id: assetId }) },
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'text/html; charset=utf-8');
  const html = await res.text();

  assert.ok(html.includes(`carta-${RUN}.aceite.example`), 'alvo');
  assert.ok(html.includes('xss, ssrf'), 'métodos');
  assert.ok(html.includes('/pagamentos'), 'exclusões');
  assert.ok(html.includes(versions.terms), 'versão dos Termos');
  assert.ok(html.includes('Org Aceite'), 'org');

  const start = html.indexOf(letter.LETTER_OPEN);
  const end = html.indexOf(letter.LETTER_CLOSE, start);
  assert.ok(start >= 0 && end > start, 'conteúdo delimitado');
  const content = html.slice(start + letter.LETTER_OPEN.length, end);
  const footer = /<span id="sha256">([0-9a-f]{64})<\/span>/.exec(html);
  assert.ok(footer, 'rodapé com sha256');
  assert.equal(footer[1], consent.sha256Hex(content), 'hash do rodapé = sha256 do conteúdo');
  assert.equal(footer[1], declared.body.authorization.letterSha256, 'hash = o gravado na autorização');
});

test('letter_escapes_declared_values', () => {
  assert.equal(letter.escapeHtml('<script>"x"&\'y\''), '&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;');
});

test('letter_404_without_declared_authorization', { skip: !HAS_DB }, async () => {
  const assetId = await seedAsset(`carta-legado-${RUN}.aceite.example`, { legacyAuth: true });
  const res = await letterGet(
    new Request(`https://app.profanus.test/api/assets/${assetId}/authorization-letter`, {
      headers: { authorization: `Bearer ${apiToken}` },
    }),
    { params: Promise.resolve({ id: assetId }) },
  );
  assert.equal(res.status, 404);
});

test.after(async () => {
  if (PREV_FLAG === undefined) delete process.env.PROFANUS_REQUIRE_AUTHORIZATION;
  else process.env.PROFANUS_REQUIRE_AUTHORIZATION = PREV_FLAG;
  if (PREV_HMAC === undefined) delete process.env.PROFANUS_HMAC;
  else process.env.PROFANUS_HMAC = PREV_HMAC;
  if (HAS_DB) {
    await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}' OR name LIKE '${REGISTER_ORG_PREFIX}%'`);
  }
  await pool.end();
});
