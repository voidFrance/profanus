// Integração: HMAC → deliver → reports/deliveries → portal (RLS) → replay do nonce.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';
import { eq, sql } from 'drizzle-orm';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { db, pool, withOperatorLookup, withTenant } = (await import(
  '../db/client.ts'
)) as typeof import('../db/client');
const { apiKeys, assets, deliveries, findings, orgs, reports, runs, users } = (await import(
  '../db/schema.ts'
)) as typeof import('../db/schema');
const {
  HMAC_NONCE_HEADER,
  HMAC_SIG_HEADER,
  HMAC_TS_HEADER,
  claimDeliveryNonce,
  markDeliveryNonceStatus,
  markNonceStatus,
  sign,
} = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
const { handleDeliver } = (await import('../lib/operator/deliver.ts')) as typeof import('../lib/operator/deliver');
const { dbDeliverStore } = (await import('../lib/operator/store.ts')) as typeof import('../lib/operator/store');
const { getPortalReport, getPortalView } = (await import('../lib/queries/portal.ts')) as typeof import('../lib/queries/portal');
const { verifyPortalToken } = (await import('../lib/portal-token.ts')) as typeof import('../lib/portal-token');
const { verifySealedReport } = (await import('../lib/report.ts')) as typeof import('../lib/report');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = randomUUID();
const OTHER_ORG = randomUUID();
const ASSET = randomUUID();
const RUN = randomUUID();
const USER = randomUUID();
const SECRET = 'portal-db-test-hmac-secret-0123456789';
const PORTAL_SECRET = 'portal-db-test-portal-secret-0123456789';
const NONCE = `deliver-${randomUUID()}`;
const TS = Math.floor(Date.now() / 1000);
const BODY = JSON.stringify({ run_id: RUN });
const slug = `portal-deliver-${ORG.slice(0, 8)}`;
const prev = {
  hmac: process.env.PROFANUS_HMAC,
  portal: process.env.PROFANUS_PORTAL_SECRET,
  evidence: process.env.PROFANUS_EVIDENCE_DIR,
};
let mailCalls = 0;

function signed(nonce = NONCE): Request {
  return new Request('https://app.profanus.test/api/internal/deliver', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      [HMAC_TS_HEADER]: String(TS),
      [HMAC_NONCE_HEADER]: nonce,
      [HMAC_SIG_HEADER]: sign(BODY, TS, nonce, SECRET),
    },
    body: BODY,
  });
}

async function deliver(nonce = NONCE): Promise<Response> {
  return handleDeliver(signed(nonce), {
    store: dbDeliverStore,
    nonce: {
      claim: (value, route, rawBody) =>
        db.transaction((tx) => claimDeliveryNonce(tx, value, route, rawBody)),
      markStatus: (value, status) => db.transaction((tx) => markNonceStatus(tx, value, status)),
    },
    mailer: async () => {
      mailCalls += 1;
      return { ok: true, providerId: 'test-provider' };
    },
    baseUrl: 'https://profanus.test',
    portalSecret: PORTAL_SECRET,
  });
}

test.before(async () => {
  if (!HAS_DB) return;
  process.env.PROFANUS_HMAC = SECRET;
  process.env.PROFANUS_PORTAL_SECRET = PORTAL_SECRET;
  process.env.PROFANUS_EVIDENCE_DIR = `/tmp/opencode/portal-ev-${ORG}`;
  await pool.query('DELETE FROM orgs WHERE slug = ANY($1)', [[slug, `${slug}-other`]]);
  await pool.query('INSERT INTO orgs (id, name, slug) VALUES ($1, $2, $3)', [ORG, 'Portal Test', slug]);
  await pool.query('INSERT INTO orgs (id, name, slug) VALUES ($1, $2, $3)', [
    OTHER_ORG,
    'Outra Org',
    `${slug}-other`,
  ]);
  await withTenant(ORG, async (tx) => {
    await tx.insert(users).values({
      id: USER,
      orgId: ORG,
      email: `owner-${ORG.slice(0, 8)}@example.com`,
      passwordHash: 'x',
      role: 'owner',
    });
    await tx.insert(assets).values({
      id: ASSET,
      orgId: ORG,
      kind: 'domain',
      value: 'portal.example.test',
      verifyToken: 't',
      verifiedAt: new Date(),
    });
    await tx.insert(runs).values({
      id: RUN,
      orgId: ORG,
      assetId: ASSET,
      state: 'done',
      profile: 'quick',
      mode: 'fixture',
      startedAt: new Date(),
      finishedAt: new Date(),
    });
    await tx.insert(findings).values({
      runId: RUN,
      orgId: ORG,
      severity: 'high',
      cwe: ['CWE-79'],
      endpoint: 'https://portal.example.test/search?q=1',
      confidence: 'proved',
      title: 'XSS no portal',
      evidencePath: 'ev/x.json',
      remediation: 'escapar a saída',
    });
    await tx.execute(sql`INSERT INTO coverage (run_id, stage, tested, skipped) VALUES (${RUN}, 'e3', 3, 0)`);
  });
});

test.after(async () => {
  if (HAS_DB) {
    await pool.query('DELETE FROM hmac_nonces WHERE nonce = $1', [NONCE]);
    await pool.query('DELETE FROM orgs WHERE id = ANY($1)', [[ORG, OTHER_ORG]]);
  }
  if (prev.hmac === undefined) delete process.env.PROFANUS_HMAC;
  else process.env.PROFANUS_HMAC = prev.hmac;
  if (prev.portal === undefined) delete process.env.PROFANUS_PORTAL_SECRET;
  else process.env.PROFANUS_PORTAL_SECRET = prev.portal;
  if (prev.evidence === undefined) delete process.env.PROFANUS_EVIDENCE_DIR;
  else process.env.PROFANUS_EVIDENCE_DIR = prev.evidence;
  await pool.end();
});

test('deliver sela, grava entrega, abre o portal da org e replay não duplica', { skip: !HAS_DB }, async () => {
  const first = await deliver();
  assert.equal(first.status, 200);
  const body = (await first.json()) as {
    idempotent: boolean;
    portalUrl: string;
    report: { id: string; sha256: string; reused: boolean };
    delivery: { state: string };
  };
  assert.equal(body.idempotent, false);
  assert.equal(body.delivery.state, 'sent');
  assert.equal(body.report.reused, false);
  assert.equal(mailCalls, 1);

  const token = body.portalUrl.split('/p/')[1] ?? '';
  const claims = await verifyPortalToken(token, { secret: PORTAL_SECRET });
  assert.equal(claims.ok, true);
  if (claims.ok) assert.equal(claims.orgId, ORG);

  const reportRows = await withTenant(ORG, (tx) =>
    tx.select().from(reports).where(eq(reports.runId, RUN)),
  );
  assert.equal(reportRows.length, 1);
  const sealed = reportRows[0];
  assert.ok(sealed);
  assert.deepEqual(verifySealedReport(sealed.markdown), {
    ok: true,
    runId: RUN,
    sha256: sealed.sha256,
  });

  const deliveryRows = await withTenant(ORG, (tx) =>
    tx.select().from(deliveries).where(eq(deliveries.runId, RUN)),
  );
  assert.equal(deliveryRows.length, 1);
  assert.equal(deliveryRows[0]?.state, 'sent');
  assert.equal(deliveryRows[0]?.providerId, 'test-provider');

  const view = await getPortalView(ORG, null);
  assert.ok(view?.selected);
  assert.equal(view.selected.asset.value, 'portal.example.test');
  assert.equal(view.selected.findings.length, 1);
  assert.equal(view.selected.findings[0]?.title, 'XSS no portal');
  assert.equal(view.selected.report.sha256, body.report.sha256);

  const md = await getPortalReport(ORG, RUN);
  assert.ok(md);
  assert.deepEqual(verifySealedReport(md.markdown), {
    ok: true,
    runId: RUN,
    sha256: body.report.sha256,
  });

  // Replay do mesmo nonce/corpo: 200 idempotente, sem e-mail nem entrega nova.
  const replay = await deliver();
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), { ok: true, idempotent: true });
  assert.equal(mailCalls, 1);
  const afterReplay = await withTenant(ORG, (tx) =>
    tx.select().from(deliveries).where(eq(deliveries.runId, RUN)),
  );
  assert.equal(afterReplay.length, 1);

  // Outro nonce = nova tentativa de entrega; o relatório selado é reutilizado.
  const second = await deliver(`deliver-${randomUUID()}`);
  assert.equal(second.status, 200);
  const secondBody = (await second.json()) as { report: { reused: boolean } };
  assert.equal(secondBody.report.reused, true);
  assert.equal(mailCalls, 2);
  const afterSecond = await withTenant(ORG, (tx) =>
    tx.select().from(deliveries).where(eq(deliveries.runId, RUN)),
  );
  assert.equal(afterSecond.length, 2);

  // RLS: outra org não enxerga o relatório/portal deste run.
  assert.equal(await getPortalReport(OTHER_ORG, RUN), null);
  const otherView = await getPortalView(OTHER_ORG, null);
  assert.equal(otherView?.selected, null);
  assert.equal(otherView?.runs.length, 0);
});

test('withOperatorLookup não ativa policies de login cross-tenant', { skip: !HAS_DB }, async () => {
  const rows = await withOperatorLookup(async (tx) => {
    // Superuser ignora FORCE RLS; o teste precisa do papel NOBYPASSRLS da app.
    await tx.execute(sql`SET LOCAL ROLE rls`);
    return {
      users: await tx.select().from(users),
      apiKeys: await tx.select().from(apiKeys),
      run: await tx.select().from(runs).where(eq(runs.id, RUN)),
    };
  });
  assert.equal(rows.users.length, 0, 'app.org_id sentinela não pode casar users_auth_lookup');
  assert.equal(rows.apiKeys.length, 0, 'app.org_id sentinela não pode casar api_keys_auth_lookup');
  assert.equal(rows.run.length, 1, 'o lookup do operador continua enxergando o run');
});

test('nonce de entrega: falha libera retry e sucesso vira idempotente', { skip: !HAS_DB }, async () => {
  const nonce = `deliver-state-${randomUUID()}`;
  const body = '{"run_id":"x"}';
  try {
    assert.equal(await db.transaction((tx) => claimDeliveryNonce(tx, nonce, 'test', body)), 'fresh');
    await db.transaction((tx) => markNonceStatus(tx, nonce, 500));
    assert.equal(
      await db.transaction((tx) => claimDeliveryNonce(tx, nonce, 'test', body)),
      'fresh',
      'status 500 tem de permitir nova tentativa',
    );
    await db.transaction((tx) => markNonceStatus(tx, nonce, 200));
    assert.equal(
      await db.transaction((tx) => claimDeliveryNonce(tx, nonce, 'test', body)),
      'idempotent',
    );
    await db.transaction((tx) => markDeliveryNonceStatus(tx, nonce, 500));
    const terminal = await db.transaction((tx) =>
      tx.execute(sql`SELECT status FROM hmac_nonces WHERE nonce = ${nonce}`),
    );
    assert.equal(
      (terminal.rows[0] as { status: number }).status,
      200,
      'status terminal não pode ser rebaixado por outra tentativa',
    );
  } finally {
    await pool.query('DELETE FROM hmac_nonces WHERE nonce = $1', [nonce]);
  }
});