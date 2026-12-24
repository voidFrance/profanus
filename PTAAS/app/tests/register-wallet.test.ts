// Cadastro cria a carteira com saldo 0, na mesma transação da org, sem crédito inicial.
// Corre: node --env-file=.env --test tests/register-wallet.test.ts   (a partir de app/)
// Sem DATABASE_URL, skip honesto. Assume 0004 + 0009 + 0018 + policies.
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { POST: registerPost } = (await import(
  '../app/api/auth/register/route.ts'
)) as typeof import('../app/api/auth/register/route');
const { ensureWallet } = (await import('../lib/credits.ts')) as typeof import('../lib/credits');
const consent = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
const helpers = (await import('./registration-helper.ts')) as typeof import('./registration-helper');

const HAS_DB = !!process.env.DATABASE_URL;
const RUN = randomUUID().slice(0, 8);
let ipSeq = 0;

function registerRequest(body: Record<string, unknown>): Request {
  ipSeq += 1;
  return new Request('https://app.profanus.test/api/auth/register', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: 'https://app.profanus.test',
      'user-agent': 'register-wallet-test/1',
      'x-real-ip': `203.0.113.${100 + ipSeq}`,
    },
    body: JSON.stringify(body),
  });
}

async function body(email: string): Promise<Record<string, unknown>> {
  const versions = await currentVersions();
  return {
    email,
    orgName: `Carteira ${RUN}`,
    acceptedTerms: versions.terms,
    acceptedPrivacy: versions.privacy,
  };
}

async function currentVersions(): Promise<{ terms: string; privacy: string }> {
  const [terms, privacy] = await Promise.all([
    consent.currentTerms('terms'),
    consent.currentTerms('privacy'),
  ]);
  return { terms: terms.version, privacy: privacy.version };
}

test('register_creates_one_wallet_with_zero_balance_and_no_grant', { skip: !HAS_DB }, async () => {
  helpers.disableOutboundMail();
  const email = `carteira-${RUN}@wallet.test`;
  const first = await registerPost(registerRequest(await body(email)));
  assert.deepEqual(await first.json(), { ok: true });
  assert.equal(first.status, 202);

  const { orgId } = await helpers.completeRegistrationForTest(email);

  // Segundo cadastro com o mesmo e-mail tem a mesma resposta e não gera carteira.
  const second = await registerPost(registerRequest(await body(email)));
  assert.equal(second.status, 202);
  assert.deepEqual(await second.json(), { ok: true });

  // ensureWallet repetido é no-op: continua uma carteira, saldo 0.
  await withTenant(orgId, (tx) => ensureWallet(tx, orgId));
  await withTenant(orgId, (tx) => ensureWallet(tx, orgId));

  const wallets = await withTenant(orgId, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`),
  );
  assert.deepEqual(wallets.rows, [{ balance: 0 }]);

  const ledger = await withTenant(orgId, (tx) =>
    tx.execute(sql`SELECT count(*)::int AS n FROM credit_transactions WHERE org_id = ${orgId}::uuid`),
  );
  assert.deepEqual(ledger.rows, [{ n: 0 }], 'sem bônus de cadastro');

  const { db } = await import('../db/client.ts');
  const { orgs } = await import('../db/schema.ts');
  const { eq } = await import('drizzle-orm');
  await db.delete(orgs).where(eq(orgs.id, orgId));
  await helpers.clearPendingRegistration(email);
});

test.after(async () => {
  await pool.end();
});