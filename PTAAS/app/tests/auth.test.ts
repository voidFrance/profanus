import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const authModulePath = '../lib/auth.ts';
const {
  ABSOLUTE_TTL_MS,
  buildSessionCookieOptions,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  IDLE_TTL_MS,
  isSessionValid,
  requireOrg,
  resolveSessionToken,
  SESSION_COOKIE_NAME,
  UnauthorizedError,
  verifyPassword,
} = (await import(authModulePath)) as typeof import('../lib/auth');

test('Argon2id hash and verify password', async () => {
  const password = 'CorrectHorseBatteryStaple99!';
  const hashed = await hashPassword(password);

  assert.ok(hashed.startsWith('$argon2id$v=19$m=19456,t=2,p=1$'), 'Expected Argon2id m=19456,t=2,p=1 PHC string');
  assert.equal(await verifyPassword(hashed, password), true);
  assert.equal(await verifyPassword(hashed, 'WrongPassword123!'), false);
});

test('session token uses 32 random bytes and sha256 digest', () => {
  const t1 = generateSessionToken();
  const t2 = generateSessionToken();
  assert.notEqual(t1, t2);
  assert.equal(Buffer.from(t1, 'base64url').length, 32);
  assert.equal(hashSessionToken(t1).length, 32);
});

test('__Host-sess cookie attributes are strictly configured', () => {
  assert.equal(SESSION_COOKIE_NAME, '__Host-sess');

  const expires = new Date(Date.now() + IDLE_TTL_MS);
  const opts = buildSessionCookieOptions(expires);

  assert.equal(opts.httpOnly, true);
  assert.equal(opts.secure, true);
  assert.equal(opts.sameSite, 'lax');
  assert.equal(opts.path, '/');
  assert.equal('domain' in opts, false);
  assert.equal(opts.expires?.getTime(), expires.getTime());
});

test('expired or revoked session is rejected', () => {
  const now = new Date();
  const futureIdle = new Date(now.getTime() + IDLE_TTL_MS);
  const futureAbs = new Date(now.getTime() + ABSOLUTE_TTL_MS);

  assert.equal(
    isSessionValid({ expiresAt: futureIdle, absoluteExpiresAt: futureAbs, revokedAt: null }, now),
    true,
  );

  // Idle expired
  assert.equal(
    isSessionValid(
      { expiresAt: new Date(now.getTime() - 1000), absoluteExpiresAt: futureAbs, revokedAt: null },
      now,
    ),
    false,
  );

  // Absolute expired
  assert.equal(
    isSessionValid(
      { expiresAt: futureIdle, absoluteExpiresAt: new Date(now.getTime() - 1000), revokedAt: null },
      now,
    ),
    false,
  );

  // Revoked
  assert.equal(
    isSessionValid(
      { expiresAt: futureIdle, absoluteExpiresAt: futureAbs, revokedAt: new Date(now.getTime() - 1000) },
      now,
    ),
    false,
  );
});

test('resolveSessionToken returns null for expired session and slides valid session', async () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const token = generateSessionToken();
  let touched = false;

  const expired = await resolveSessionToken(
    token,
    {
      findByTokenHash: async () => ({
        sessionId: 's1',
        userId: 'u1',
        orgId: 'o1',
        email: 'a@b.com',
        role: 'owner',
        orgName: 'Org',
        orgSlug: 'org',
        expiresAt: new Date(now.getTime() - 1),
        absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_TTL_MS),
        revokedAt: null,
      }),
      touchSession: async () => {
        touched = true;
      },
    },
    now,
  );
  assert.equal(expired, null);
  assert.equal(touched, false);

  let nextExpiry: Date | null = null;
  const active = await resolveSessionToken(
    token,
    {
      findByTokenHash: async (hash) => {
        assert.deepEqual(hash, hashSessionToken(token));
        return {
          sessionId: 's1',
          userId: 'u1',
          orgId: 'o1',
          email: 'a@b.com',
          role: 'owner',
          orgName: 'Org',
          orgSlug: 'org',
          expiresAt: new Date(now.getTime() + 60_000),
          absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_TTL_MS),
          revokedAt: null,
        };
      },
      touchSession: async (_id, _lastSeen, exp) => {
        touched = true;
        nextExpiry = exp;
      },
    },
    now,
  );
  assert.equal(active?.orgId, 'o1');
  assert.equal(touched, true);
  assert.equal((nextExpiry as Date | null)?.getTime(), now.getTime() + IDLE_TTL_MS);

  // Missing token returns null without touching DB
  touched = false;
  assert.equal(
    await resolveSessionToken(
      undefined,
      {
        findByTokenHash: async () => {
          throw new Error('should not query');
        },
        touchSession: async () => {
          touched = true;
        },
      },
      now,
    ),
    null,
  );
  assert.equal(touched, false);

  // Idle renewal clamps at absoluteExpiresAt
  const nearAbsolute = new Date(now.getTime() + 60_000);
  let clampedExpiry: Date | null = null;
  await resolveSessionToken(
    token,
    {
      findByTokenHash: async () => ({
        sessionId: 's2',
        userId: 'u1',
        orgId: 'o1',
        email: 'a@b.com',
        role: 'owner',
        orgName: 'Org',
        orgSlug: 'org',
        expiresAt: new Date(now.getTime() + 30_000),
        absoluteExpiresAt: nearAbsolute,
        revokedAt: null,
      }),
      touchSession: async (_id, _lastSeen, exp) => {
        clampedExpiry = exp;
      },
    },
    now,
  );
  assert.equal((clampedExpiry as Date | null)?.getTime(), nearAbsolute.getTime());
});

test('requireOrg returns userId/orgId or throws 401 UnauthorizedError', async () => {
  await assert.rejects(
    () => requireOrg(async () => null),
    (err: unknown) => err instanceof UnauthorizedError && err.status === 401,
  );

  const ctx = await requireOrg(async () => ({
    sessionId: 's1',
    userId: 'u1',
    orgId: 'o1',
    email: 'a@b.com',
    role: 'owner',
    orgName: 'Org',
    orgSlug: 'org',
  }));
  assert.deepEqual(ctx, { userId: 'u1', orgId: 'o1' });
});

test(
  'cadastro nao revela e-mail existente',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const registerRoutePath = '../app/api/auth/register/route.ts';
    const { POST: registerPost } = (await import(registerRoutePath)) as typeof import('../app/api/auth/register/route');
    const { currentTerms } = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
    const helpers = (await import('./registration-helper.ts')) as typeof import('./registration-helper');
    helpers.disableOutboundMail();

    const email = `dup-${Date.now()}@example.com`;
    const payload = {
      email,
      orgName: 'Duplicate Test Org',
      acceptedTerms: (await currentTerms('terms')).version,
      acceptedPrivacy: (await currentTerms('privacy')).version,
    };
    // IP próprio por execução: o limite de registro é por IP e não pode vazar entre rodadas.
    const headers = {
      'content-type': 'application/json',
      origin: 'http://localhost',
      'x-real-ip': `198.51.100.${(Date.now() % 200) + 20}`,
    };

    const post = () =>
      registerPost(
        new Request('http://localhost/api/auth/register', {
          method: 'POST',
          headers,
          body: JSON.stringify(payload),
        }),
      );

    const res1 = await post();
    assert.equal(res1.status, 202);
    assert.deepEqual(await res1.json(), { ok: true });
    assert.equal(res1.headers.get('set-cookie'), null, 'cadastro não abre sessão');

    const { orgId } = await helpers.completeRegistrationForTest(email);

    // E-mail já cadastrado: mesma resposta, sem cookie e sem revelar a conta.
    const res2 = await post();
    assert.equal(res2.status, 202);
    assert.deepEqual(await res2.json(), { ok: true });
    assert.equal(res2.headers.get('set-cookie'), null);

    const { db } = (await import('../db/client.ts')) as typeof import('../db/client');
    const { orgs } = (await import('../db/schema.ts')) as typeof import('../db/schema');
    const { eq } = await import('drizzle-orm');
    await db.delete(orgs).where(eq(orgs.id, orgId));
    await helpers.clearPendingRegistration(email);
  },
);

test(
  'logout com token revogado nao derruba sessoes vivas',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const { randomUUID } = await import('node:crypto');
    const { and, eq, isNull } = await import('drizzle-orm');
    const { db, withTenant } = (await import('../db/client.ts')) as typeof import('../db/client');
    const { orgs, users, sessions } = (await import('../db/schema.ts')) as typeof import('../db/schema');
    const {
      createSession,
      hashSessionToken,
      revokeAllSessionsForToken,
      revokeSessionByToken,
    } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');

    const orgId = randomUUID();
    const userId = randomUUID();
    await db.insert(orgs).values({ id: orgId, name: 'Logout QA', slug: `logout-${orgId.slice(0, 8)}` });
    await withTenant(orgId, (tx) =>
      tx.insert(users).values({
        id: userId,
        orgId,
        email: `logout-${orgId.slice(0, 8)}@qa.profanus.test`,
        passwordHash: 'x',
      }),
    );

    try {
      const old = await createSession(userId);
      await revokeSessionByToken(old.token);
      const live = await createSession(userId);

      assert.equal(await revokeAllSessionsForToken(old.token), 0);

      const [row] = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(eq(sessions.tokenHash, hashSessionToken(live.token)), isNull(sessions.revokedAt)));
      assert.ok(row, 'a sessao viva nao pode ser revogada por um token antigo');
    } finally {
      await db.delete(orgs).where(eq(orgs.id, orgId));
    }
  },
);
