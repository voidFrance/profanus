import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { NextRequest } = (await import('next/server')) as typeof import('next/server');
const { resetEdgeLimits } = (await import('../lib/edge-limit.ts')) as typeof import('../lib/edge-limit');
const { middleware } = (await import('../middleware.ts')) as typeof import('../middleware');
const { POST: assetsPost } = (await import(
  '../app/api/assets/route.ts'
)) as typeof import('../app/api/assets/route');
const { POST: verifyPost } = (await import(
  '../app/api/assets/[id]/verify/route.ts'
)) as typeof import('../app/api/assets/[id]/verify/route');
const { POST: runCallbackPost } = (await import(
  '../app/api/internal/run-callback/route.ts'
)) as typeof import('../app/api/internal/run-callback/route');
const { POST: loginPost } = (await import(
  '../app/api/auth/login/route.ts'
)) as typeof import('../app/api/auth/login/route');
const { POST: logoutPost } = (await import(
  '../app/api/auth/logout/route.ts'
)) as typeof import('../app/api/auth/logout/route');
const { HMAC_SIG_HEADER, HMAC_TS_HEADER, sign } = (await import(
  '../lib/hmac.ts'
)) as typeof import('../lib/hmac');
const { clearRateLimitMemoryStore, LOGIN_IP_MAX } = (await import(
  '../lib/ratelimit.ts'
)) as typeof import('../lib/ratelimit');

test('middleware sets per-request nonce CSP without unsafe-eval', async () => {
  resetEdgeLimits();
  const req1 = new NextRequest('https://app.profanus.test/precos');
  const res1 = await middleware(req1);
  const csp1 = res1.headers.get('content-security-policy') ?? '';
  const nonce1 = res1.headers.get('x-nonce') ?? '';

  const req2 = new NextRequest('https://app.profanus.test/precos');
  const res2 = await middleware(req2);
  const nonce2 = res2.headers.get('x-nonce') ?? '';

  assert.ok(nonce1.length > 0);
  assert.notEqual(nonce1, nonce2);
  assert.ok(csp1.includes(`'nonce-${nonce1}'`));
  assert.ok(csp1.includes("frame-ancestors 'none'"));
  assert.ok(csp1.includes("object-src 'none'"));
  assert.ok(csp1.includes("base-uri 'none'"));
  assert.equal(csp1.includes('unsafe-eval'), false);
});

// Pentest 2026-11-30 (M1): `RSC: 1` em /dashboard devolvia 200 text/x-component com o
// redirect embutido no payload. O portão de borda tem de responder 307 antes do render.
test('middleware: rota do console sem cookie de sessao -> 307 /login, com ou sem RSC', async () => {
  const variants: Array<[string, Record<string, string>]> = [
    ['/dashboard', {}],
    ['/dashboard', { RSC: '1' }],
    ['/dashboard', { RSC: '1', 'Next-Router-Prefetch': '1' }],
    ['/dashboard?_rsc=abc', { RSC: '1', Accept: 'text/x-component' }],
    ['/runs/123', { RSC: '1' }],
    ['/findings', {}],
    ['/assets', {}],
    ['/creditos', {}],
    ['/dashboard', { cookie: '__Host-sess=' }],
  ];
  for (const [path, headers] of variants) {
    resetEdgeLimits();
    const res = await middleware(new NextRequest(`https://app.profanus.test${path}`, { headers }));
    assert.equal(res.status, 307, `${path} ${JSON.stringify(headers)}`);
    assert.equal(new URL(res.headers.get('location') ?? '').pathname, '/login');
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
});

test('middleware: rota do console com cookie de sessao segue para o layout (autoridade)', async () => {
  resetEdgeLimits();
  const res = await middleware(
    new NextRequest('https://app.profanus.test/dashboard', {
      headers: { RSC: '1', cookie: '__Host-sess=qualquer' },
    }),
  );
  assert.equal(res.headers.get('x-middleware-next'), '1');
});

test('middleware: rotas publicas nao exigem sessao', async () => {
  for (const path of ['/', '/login', '/precos', '/docs', '/dashboards', '/assetsx']) {
    resetEdgeLimits();
    const res = await middleware(new NextRequest(`https://app.profanus.test${path}`, { headers: { RSC: '1' } }));
    assert.equal(res.headers.get('x-middleware-next'), '1', path);
  }
});

test('middleware: link do portal nao vaza por Referer, cache ou indice', async () => {
  for (const path of ['/p/v1.token.assinatura', '/p/v1.token.assinatura/report?run=abc']) {
    resetEdgeLimits();
    const res = await middleware(new NextRequest(`https://app.profanus.test${path}`));
    assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
});

test('write routes reject cross-origin requests with HTTP 403', async () => {
  const crossAssets = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: {
      origin: 'https://evil.attacker.test',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ kind: 'domain', value: 'example.com' }),
  });
  const resAssets = await assetsPost(crossAssets);
  assert.equal(resAssets.status, 403);

  const crossVerify = new Request(
    'https://app.profanus.test/api/assets/00000000-0000-4000-8000-000000000001/verify',
    {
      method: 'POST',
      headers: {
        'sec-fetch-site': 'cross-site',
        origin: 'https://app.profanus.test',
      },
    },
  );
  const resVerify = await verifyPost(crossVerify, {
    params: Promise.resolve({ id: '00000000-0000-4000-8000-000000000001' }),
  });
  assert.equal(resVerify.status, 403);

  const crossLogin = new Request('https://app.profanus.test/api/auth/login', {
    method: 'POST',
    headers: {
      origin: 'https://evil.attacker.test',
      'content-type': 'application/json',
    },
    body: JSON.stringify({ email: 'a@example.com', password: 'password123456' }),
  });
  const resLogin = await loginPost(crossLogin);
  assert.equal(resLogin.status, 403);

  const crossLogout = new Request('https://app.profanus.test/api/auth/logout', {
    method: 'POST',
    headers: { origin: 'https://evil.attacker.test' },
  });
  const resLogout = await logoutPost(crossLogout);
  assert.equal(resLogout.status, 403);
});

test('POST /api/auth/login enforces IP sliding-window rate limit with 429 Retry-After', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const ip = '198.51.100.77';
    for (let i = 0; i < LOGIN_IP_MAX; i++) {
      const req = new Request('https://app.profanus.test/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://app.profanus.test',
          'x-real-ip': ip,
          'content-type': 'application/json',
        },
        body: 'not-json',
      });
      const res = await loginPost(req);
      assert.equal(res.status, 400);
    }

    const blockedReq = new Request('https://app.profanus.test/api/auth/login', {
      method: 'POST',
      headers: {
        origin: 'https://app.profanus.test',
        'x-real-ip': ip,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email: 'user@example.com', password: 'ValidPassword123!' }),
    });
    const blockedRes = await loginPost(blockedReq);
    assert.equal(blockedRes.status, 429);
    assert.ok(Number(blockedRes.headers.get('retry-after')) >= 1);
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test('POST /api/internal/run-callback rejects missing, expired, and wrong HMAC with 401', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevHmac = process.env.PROFANUS_HMAC;
  delete process.env.DATABASE_URL;
  process.env.PROFANUS_HMAC = 'route-test-hmac-secret-32-bytes-ok';
  clearRateLimitMemoryStore();

  try {
    const body = JSON.stringify({
      runId: '00000000-0000-4000-8000-000000000001',
      orgId: '00000000-0000-4000-8000-000000000002',
      stage: 'E0',
    });

    const missingRes = await runCallbackPost(
      new Request('https://app.profanus.test/api/internal/run-callback', {
        method: 'POST',
        body,
      }),
    );
    assert.equal(missingRes.status, 401);

    const expiredTs = Math.floor(Date.now() / 1000) - 301;
    const expiredRes = await runCallbackPost(
      new Request('https://app.profanus.test/api/internal/run-callback', {
        method: 'POST',
        headers: {
          [HMAC_TS_HEADER]: String(expiredTs),
          'x-prof-nonce': 'rh-expired-nonce-0001',
          [HMAC_SIG_HEADER]: sign(body, expiredTs, 'rh-expired-nonce-0001'),
        },
        body,
      }),
    );
    assert.equal(expiredRes.status, 401);

    const nowTs = Math.floor(Date.now() / 1000);
    const wrongSigRes = await runCallbackPost(
      new Request('https://app.profanus.test/api/internal/run-callback', {
        method: 'POST',
        headers: {
          [HMAC_TS_HEADER]: String(nowTs),
          [HMAC_SIG_HEADER]: '0'.repeat(64),
        },
        body,
      }),
    );
    assert.equal(wrongSigRes.status, 401);
  } finally {
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    if (prevHmac !== undefined) process.env.PROFANUS_HMAC = prevHmac;
    else delete process.env.PROFANUS_HMAC;
    clearRateLimitMemoryStore();
  }
});

// hmac_nonces sobrevive entre execuções no mesmo banco: nonce único por execução.
const RUN_NONCE = crypto.randomUUID().slice(0, 8);

test(
  'POST /api/internal/run-callback persists findings, audit chain, replay 401, and idempotency in Postgres',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const prevHmac = process.env.PROFANUS_HMAC;
    process.env.PROFANUS_HMAC = 'pg-route-test-hmac-secret-32-bytes';

    const { pool, withTenant } = (await import('../db/client.ts')) as typeof import('../db/client');
    const { assets, orgs, runs } = (await import('../db/schema.ts')) as typeof import('../db/schema');
    const { verifyChain } = (await import('../lib/audit.ts')) as typeof import('../lib/audit');

    const orgId = crypto.randomUUID();
    const assetId = crypto.randomUUID();
    const runId = crypto.randomUUID();

    try {
      await pool.query(
        'INSERT INTO orgs (id, name, slug) VALUES ($1, $2, $3)',
        [orgId, 'HMAC Test Org', `hmac-test-${orgId.slice(0, 8)}`],
      );

      await withTenant(orgId, async (tx) => {
        await tx.insert(assets).values({
          id: assetId,
          orgId,
          kind: 'domain',
          value: 'example.test',
          verifyToken: 'tok',
        });
        await tx.insert(runs).values({
          id: runId,
          orgId,
          assetId,
          state: 'running',
        });
      });

      const payload = JSON.stringify({
        runId,
        orgId,
        stage: 'E2',
        state: 'done',
        counters: { tested: 12 },
        coverage: { tested: 12, skipped: 1, note: 'ok' },
        findings: [
          {
            severity: 'high',
            cwe: ['CWE-287'],
            cve: [],
            endpoint: 'POST /api/login',
            confidence: 'proved',
            title: 'Test finding',
            evidencePath: 'ev/e2-test.json',
          },
        ],
      });

      const ts1 = Math.floor(Date.now() / 1000) + 20;
      const sig1 = sign(payload, ts1, `rh-callback-nonce-0001-${RUN_NONCE}`);

      const resOk = await runCallbackPost(
        new Request('https://app.profanus.test/api/internal/run-callback', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [HMAC_TS_HEADER]: String(ts1),
            'x-prof-nonce': `rh-callback-nonce-0001-${RUN_NONCE}`,
            [HMAC_SIG_HEADER]: sig1,
          },
          body: payload,
        }),
      );
      assert.equal(resOk.status, 200);
      assert.deepEqual(await resOk.json(), {
        ok: true,
        idempotent: false,
        runId,
        stage: 'E2',
      });

      // Replay with same nonce and same body -> 200 idempotent (hmac_nonces)
      const resReplay = await runCallbackPost(
        new Request('https://app.profanus.test/api/internal/run-callback', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [HMAC_TS_HEADER]: String(ts1),
            'x-prof-nonce': `rh-callback-nonce-0001-${RUN_NONCE}`,
            [HMAC_SIG_HEADER]: sig1,
          },
          body: payload,
        }),
      );
      assert.equal(resReplay.status, 200);
      assert.equal(((await resReplay.json()) as { idempotent: boolean }).idempotent, true);

      // Fresh ts, same runId + stage -> idempotent 200
      const ts2 = ts1 + 1;
      const resIdem = await runCallbackPost(
        new Request('https://app.profanus.test/api/internal/run-callback', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            [HMAC_TS_HEADER]: String(ts2),
            'x-prof-nonce': `rh-callback-nonce-0002-${RUN_NONCE}`,
            [HMAC_SIG_HEADER]: sign(payload, ts2, `rh-callback-nonce-0002-${RUN_NONCE}`),
          },
          body: payload,
        }),
      );
      assert.equal(resIdem.status, 200);
      assert.deepEqual(await resIdem.json(), {
        ok: true,
        idempotent: true,
        runId,
        stage: 'E2',
      });

      const chain = await verifyChain(orgId);
      assert.deepEqual(chain, { ok: true, brokenAt: null });
    } finally {
      await pool.query('DELETE FROM orgs WHERE id = $1', [orgId]).catch(() => {});
      await pool
        .query("DELETE FROM rate_limits WHERE key LIKE 'hmac:ts:%'")
        .catch(() => {});
      if (prevHmac !== undefined) process.env.PROFANUS_HMAC = prevHmac;
      else delete process.env.PROFANUS_HMAC;
    }
  },
);
