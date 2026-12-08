import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { POST: declareAuth } = (await import(
  '../app/api/assets/[id]/authorization/route.ts'
)) as typeof import('../app/api/assets/[id]/authorization/route');
const { createSession, SESSION_COOKIE_NAME } = (await import(
  '../lib/auth.ts'
)) as typeof import('../lib/auth');
const { currentTerms } = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
const { resolveClientIpWithSource } = (await import(
  '../lib/client-ip.ts'
)) as typeof import('../lib/client-ip');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SLUG = 'org-auth-ip-source';

let sessionCookie = '';
let assetId = '';

test.before(async () => {
  if (!HAS_DB) return;
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Auth IP', '${SLUG}')`);
  const userId = randomUUID();
  assetId = randomUUID();
  const terms = (await currentTerms('terms')).version;
  const privacy = (await currentTerms('privacy')).version;

  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`
      INSERT INTO users (id, org_id, email, password_hash, role)
      VALUES (${userId}::uuid, ${ORG}::uuid, ${`auth-ip-${userId.slice(0, 8)}@example.com.br`}, 'x', 'owner')`);
    await tx.execute(sql`
      INSERT INTO consents (user_id, org_id, kind, version) VALUES
        (${userId}::uuid, ${ORG}::uuid, 'terms', ${terms}),
        (${userId}::uuid, ${ORG}::uuid, 'privacy', ${privacy})`);
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token, verified_at, verification_expires_at, verified_ip, verified_channel)
      VALUES (${assetId}::uuid, ${ORG}::uuid, 'domain', 'ip-source.example.com.br', 'tok',
              now(), now() + interval '7 days', '203.0.113.10', 'dns_txt')`);
  });

  const sess = await createSession(userId, { ip: null, ua: 'test' });
  sessionCookie = `${SESSION_COOKIE_NAME}=${sess.token}`;
});

test.after(async () => {
  if (HAS_DB) await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.end();
});

test('resolveClientIpWithSource distinguishes header, socket, and missing', () => {
  const noIp = new Request('https://app.profanus.test/api/test');
  assert.deepEqual(resolveClientIpWithSource(noIp), { ip: null, source: 'missing' });

  const withHeader = new Request('https://app.profanus.test/api/test', {
    headers: { 'x-forwarded-for': '198.51.100.7, 203.0.113.9' },
  });
  assert.deepEqual(resolveClientIpWithSource(withHeader), { ip: '203.0.113.9', source: 'header' });

  const withSocket = new Request('https://app.profanus.test/api/test') as Request & { ip?: string };
  withSocket.ip = '192.0.2.44';
  assert.deepEqual(resolveClientIpWithSource(withSocket), { ip: '192.0.2.44', source: 'socket' });
});

test('POST /api/assets/:id/authorization without X-Forwarded-For or remote address stores acceptedIp=null and acceptedIpSource=missing', { skip: !HAS_DB }, async () => {
  const now = new Date();
  const windowFrom = new Date(now.getTime() - 60_000).toISOString();
  const windowTo = new Date(now.getTime() + 7 * 86_400_000).toISOString();

  const res = await declareAuth(
    new Request(`https://app.profanus.test/api/assets/${assetId}/authorization`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://app.profanus.test',
        cookie: sessionCookie,
      },
      body: JSON.stringify({
        declaredPowers: true,
        notifiedProvider: true,
        methods: ['GET', 'HEAD'],
        maxRps: 5,
        windowFrom,
        windowTo,
        exclusions: [],
      }),
    }),
    { params: Promise.resolve({ id: assetId }) },
  );

  const body = (await res.json()) as { authorization: { id: string; acceptedIp: string | null; acceptedIpSource: string } };
  assert.equal(res.status, 201, JSON.stringify(body));
  assert.equal(body.authorization.acceptedIp, null);
  assert.equal(body.authorization.acceptedIpSource, 'missing');

  const rows = await withTenant(ORG, (tx) =>
    tx.execute(sql`
      SELECT accepted_ip, accepted_ip_source FROM authorizations WHERE id = ${body.authorization.id}::uuid
    `),
  );
  const row = rows.rows[0] as { accepted_ip: string | null; accepted_ip_source: string };
  assert.equal(row.accepted_ip, null);
  assert.equal(row.accepted_ip_source, 'missing');
});
