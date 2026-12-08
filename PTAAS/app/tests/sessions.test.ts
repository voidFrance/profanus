// Sessões: uma viva por usuário (achado A2 do pentest de 02/12/2026).
// Corre: node --env-file=.env --test tests/sessions.test.ts   (a partir de app/)
// `sessions` é tabela global (sem RLS); `users` é de tenant e entra por withTenant.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { createSession, hashSessionToken, revokeAllSessionsForToken, revokeOtherSessions } =
  (await import('../lib/auth.ts')) as typeof import('../lib/auth');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = '99999999-9999-4999-8999-999999999999';
const USER = '9a9a9a9a-9a9a-4a9a-8a9a-9a9a9a9a9a9a';

async function alive(): Promise<number> {
  const r = await pool.query(
    'SELECT count(*)::int AS c FROM sessions WHERE user_id = $1 AND revoked_at IS NULL',
    [USER],
  );
  return r.rows[0].c as number;
}

test.before(async () => {
  if (!HAS_DB) return;
  await pool.query(`DELETE FROM orgs WHERE id = '${ORG}'::uuid`);
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Sessions', 'sessions-test')`,
  );
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO users (id, org_id, email, password_hash, role)
      VALUES (${USER}::uuid, ${ORG}::uuid, 'sessions@test.local', 'x', 'owner')`),
  );
});

test('login invalida a sessão anterior', { skip: !HAS_DB }, async () => {
  const s1 = await createSession(USER, {});
  const s2 = await createSession(USER, {});
  assert.equal(await alive(), 2);

  const revoked = await revokeOtherSessions(USER, s2.token);

  assert.equal(revoked, 1, 'só a outra sessão é revogada');
  assert.equal(await alive(), 1, 'fica exatamente uma sessão viva');
  const old = await pool.query('SELECT revoked_at FROM sessions WHERE token_hash = $1', [
    hashSessionToken(s1.token),
  ]);
  assert.ok(old.rows[0]?.revoked_at, 'a sessão antiga tem de estar revogada');
});

test('logout encerra todas as sessões do dono do token', { skip: !HAS_DB }, async () => {
  const a = await createSession(USER, {});
  const b = await createSession(USER, {});
  assert.equal(await alive(), 3, 'uma do teste anterior + as duas novas');

  const revoked = await revokeAllSessionsForToken(a.token);

  assert.equal(revoked, 3);
  assert.equal(await alive(), 0, 'não sobra sessão viva');
});

test('POST /api/auth/logout devolve no-store e expira sessao e csrf com Max-Age=0', { skip: !HAS_DB }, async () => {
  const { POST: logoutPost } = (await import(
    '../app/api/auth/logout/route.ts'
  )) as typeof import('../app/api/auth/logout/route');
  const { SESSION_COOKIE_NAME } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');
  const { CSRF_COOKIE_NAME } = (await import('../lib/csrf.ts')) as typeof import('../lib/csrf');

  const sess = await createSession(USER, {});
  const csrf = 'csrf-logout-test-token-1234567890';
  const res = await logoutPost(
    new Request('https://app.profanus.test/api/auth/logout', {
      method: 'POST',
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${sess.token}; ${CSRF_COOKIE_NAME}=${csrf}`,
        'x-csrf-token': csrf,
      },
    }),
  );

  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const setCookies = res.headers.getSetCookie();
  assert.ok(
    setCookies.some((c) => c.startsWith(`${SESSION_COOKIE_NAME}=;`) && /Max-Age=0/i.test(c)),
    `deve expirar ${SESSION_COOKIE_NAME} com Max-Age=0: ${setCookies.join(' | ')}`,
  );
  assert.ok(
    setCookies.some((c) => c.startsWith(`${CSRF_COOKIE_NAME}=;`) && /Max-Age=0/i.test(c)),
    `deve expirar ${CSRF_COOKIE_NAME} com Max-Age=0: ${setCookies.join(' | ')}`,
  );
  assert.equal(await alive(), 0, 'sessão revogada no banco');
});

test.after(async () => {
  if (HAS_DB) await pool.query(`DELETE FROM orgs WHERE id = '${ORG}'::uuid`);
  await pool.end();
});
