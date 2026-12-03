import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const {
  checkLoginLockout,
  clearLoginFailures,
  clearRateLimitMemoryStore,
  loginBackoffSec,
  recordLoginFailure,
} = (await import('../lib/ratelimit.ts')) as typeof import('../lib/ratelimit');
const { POST: loginPost } = (await import(
  '../app/api/auth/login/route.ts'
)) as typeof import('../app/api/auth/login/route');

async function withMemoryStore(fn: () => Promise<void>): Promise<void> {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();
  try {
    await fn();
  } finally {
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    clearRateLimitMemoryStore();
  }
}

test('backoff: livre até 4 falhas, 30 s na 5.ª, dobra e para em 900 s', () => {
  assert.deepEqual(
    [0, 4, 5, 6, 7, 8, 9, 10, 50].map(loginBackoffSec),
    [0, 0, 30, 60, 120, 240, 480, 900, 900],
  );
});

test('lockout por conta conta da última falha, normaliza o e-mail e zera no sucesso', async () => {
  await withMemoryStore(async () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 4; i++) {
      await recordLoginFailure('Vitima@Example.com', new Date(t0 + i * 1000));
    }
    assert.equal((await checkLoginLockout('vitima@example.com', new Date(t0 + 4000))).ok, true);

    await recordLoginFailure('vitima@example.com', new Date(t0 + 4000));
    const locked = await checkLoginLockout(' VITIMA@example.com ', new Date(t0 + 5000));
    assert.equal(locked.ok, false);
    assert.equal(locked.resetAt.getTime(), t0 + 4000 + 30_000);
    assert.equal((await checkLoginLockout('vitima@example.com', new Date(t0 + 34_000))).ok, true);

    await recordLoginFailure('vitima@example.com', new Date(t0 + 34_000));
    const second = await checkLoginLockout('vitima@example.com', new Date(t0 + 35_000));
    assert.equal(second.resetAt.getTime(), t0 + 34_000 + 60_000);

    assert.equal((await checkLoginLockout('outra@example.com', new Date(t0 + 35_000))).ok, true);

    await clearLoginFailures('vitima@example.com');
    assert.equal((await checkLoginLockout('vitima@example.com', new Date(t0 + 35_000))).ok, true);
  });
});

test('falhas expiram com a janela de 15 min', async () => {
  await withMemoryStore(async () => {
    const t0 = 1_700_000_000_000;
    for (let i = 0; i < 10; i++) {
      await recordLoginFailure('velha@example.com', new Date(t0 + i));
    }
    assert.equal((await checkLoginLockout('velha@example.com', new Date(t0 + 60_000))).ok, false);
    assert.equal((await checkLoginLockout('velha@example.com', new Date(t0 + 901_000))).ok, true);
  });
});

test('POST /api/auth/login responde 429 genérico com Retry-After para conta em backoff, antes do banco', async () => {
  await withMemoryStore(async () => {
    const now = Date.now();
    for (let i = 0; i < 5; i++) {
      await recordLoginFailure('alvo@example.com', new Date(now - 1000 + i));
    }
    const res = await loginPost(
      new Request('https://app.profanus.test/api/auth/login', {
        method: 'POST',
        headers: {
          origin: 'https://app.profanus.test',
          'x-real-ip': '198.51.100.90',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'ALVO@example.com', password: 'qualquer-coisa' }),
      }),
    );
    assert.equal(res.status, 429);
    const retryAfter = Number(res.headers.get('retry-after'));
    assert.ok(retryAfter >= 28 && retryAfter <= 30, `retry-after=${retryAfter}`);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const body = (await res.json()) as { code: string; message: string };
    assert.equal(body.code, 'rate_limited');
    assert.doesNotMatch(body.message, /alvo|account|conta|locked/i);
  });
});
