import assert from 'node:assert/strict';
import test from 'node:test';

const hmacModulePath = '../lib/hmac.ts';
const rateLimitModulePath = '../lib/ratelimit.ts';

const { sign, verify } = (await import(hmacModulePath)) as typeof import('../lib/hmac');
const { clearRateLimitMemoryStore } = (await import(
  rateLimitModulePath
)) as typeof import('../lib/ratelimit');

const TEST_SECRET = 'test-hmac-secret-32-bytes-minimum-ok';

test('HMAC verify accepts valid signature within ±300s window and rejects replay', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const nowSec = 1_700_000_500;
    const body = JSON.stringify({ runId: 'run-1', stage: 'E0' });
    const sig = sign(body, nowSec, TEST_SECRET);

    const valid = await verify(body, nowSec, sig, {
      secret: TEST_SECRET,
      nowSec,
    });
    assert.deepEqual(valid, { ok: true });

    // Replaying the same ts must be rejected
    const replay = await verify(body, nowSec, sig, {
      secret: TEST_SECRET,
      nowSec: nowSec + 5,
    });
    assert.deepEqual(replay, { ok: false, reason: 'replay' });

    // Boundary ±300s is accepted for fresh timestamps
    const boundaryPast = nowSec - 300;
    const sigPast = sign(body, boundaryPast, TEST_SECRET);
    assert.deepEqual(
      await verify(body, String(boundaryPast), `sha256=${sigPast}`, {
        secret: TEST_SECRET,
        nowSec,
      }),
      { ok: true },
    );

    const boundaryFuture = nowSec + 300;
    const sigFuture = sign(Buffer.from(body, 'utf8'), boundaryFuture, TEST_SECRET);
    assert.deepEqual(
      await verify(Buffer.from(body, 'utf8'), boundaryFuture, sigFuture, {
        secret: TEST_SECRET,
        nowSec,
      }),
      { ok: true },
    );
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test('HMAC verify rejects expired timestamps (> ±300s)', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const nowSec = 1_700_001_000;
    const body = '{"stage":"E1"}';

    const oldTs = nowSec - 301;
    const oldSig = sign(body, oldTs, TEST_SECRET);
    assert.deepEqual(
      await verify(body, oldTs, oldSig, { secret: TEST_SECRET, nowSec }),
      { ok: false, reason: 'expired' },
    );

    const futureTs = nowSec + 301;
    const futureSig = sign(body, futureTs, TEST_SECRET);
    assert.deepEqual(
      await verify(body, futureTs, futureSig, { secret: TEST_SECRET, nowSec }),
      { ok: false, reason: 'expired' },
    );

    assert.deepEqual(
      await verify(body, 'not-a-timestamp', oldSig, { secret: TEST_SECRET, nowSec }),
      { ok: false, reason: 'invalid_timestamp' },
    );
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test('HMAC verify rejects wrong signature, tampered body, and does not poison nonce store', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const nowSec = 1_700_002_000;
    const body = '{"run_id":"123","stage":"E2"}';
    const validSig = sign(body, nowSec, TEST_SECRET);

    // Tampered body
    assert.deepEqual(
      await verify('{"run_id":"123","stage":"E3"}', nowSec, validSig, {
        secret: TEST_SECRET,
        nowSec,
      }),
      { ok: false, reason: 'invalid_signature' },
    );

    // Wrong signature (flipped hex char)
    const badSig = (validSig[0] === 'a' ? 'b' : 'a') + validSig.slice(1);
    assert.deepEqual(
      await verify(body, nowSec, badSig, { secret: TEST_SECRET, nowSec }),
      { ok: false, reason: 'invalid_signature' },
    );

    // Malformed / short signature
    assert.deepEqual(
      await verify(body, nowSec, 'deadbeef', { secret: TEST_SECRET, nowSec }),
      { ok: false, reason: 'invalid_signature' },
    );

    // Valid request with same ts still succeeds because forged attempts did not consume ts
    assert.deepEqual(
      await verify(body, nowSec, validSig, { secret: TEST_SECRET, nowSec }),
      { ok: true },
    );
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test('HMAC sign/verify uses PROFANUS_HMAC env var from .env.example by default', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  const prevHmac = process.env.PROFANUS_HMAC;
  const prevHmacSecret = process.env.PROFANUS_HMAC_SECRET;
  const prevKey = process.env.PROFANUS_KEY;
  delete process.env.DATABASE_URL;
  delete process.env.PROFANUS_HMAC_SECRET;
  process.env.PROFANUS_KEY = 'encryption-key-must-not-be-used-for-hmac';
  process.env.PROFANUS_HMAC = 'hmac-secret-from-env-example-1234567890';
  clearRateLimitMemoryStore();

  try {
    const nowSec = 1_700_003_000;
    const body = '{"run_id":"run-env","stage":"E0"}';
    const sig = sign(body, nowSec);
    assert.deepEqual(await verify(body, nowSec, sig, { nowSec }), { ok: true });
    assert.deepEqual(
      await verify(body, nowSec + 1, sign(body, nowSec + 1, process.env.PROFANUS_KEY), {
        nowSec: nowSec + 1,
      }),
      { ok: false, reason: 'invalid_signature' },
    );

    // Key separation: PROFANUS_KEY alone must never be accepted as HMAC secret
    delete process.env.PROFANUS_HMAC;
    assert.deepEqual(await verify(body, nowSec + 2, sig, { nowSec: nowSec + 2 }), {
      ok: false,
      reason: 'missing_secret',
    });
  } finally {
    if (prevDbUrl !== undefined) process.env.DATABASE_URL = prevDbUrl;
    if (prevHmac !== undefined) process.env.PROFANUS_HMAC = prevHmac;
    else delete process.env.PROFANUS_HMAC;
    if (prevHmacSecret !== undefined) process.env.PROFANUS_HMAC_SECRET = prevHmacSecret;
    else delete process.env.PROFANUS_HMAC_SECRET;
    if (prevKey !== undefined) process.env.PROFANUS_KEY = prevKey;
    else delete process.env.PROFANUS_KEY;
    clearRateLimitMemoryStore();
  }
});

test(
  'Postgres HMAC verify enforces ±300s window, signature, and persistent replay protection',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const nowSec = Math.floor(Date.now() / 1000) + 10; // unique future-within-window ts per run
    const body = JSON.stringify({ runId: 'pg-run-1', stage: 'E0' });
    const sig = sign(body, nowSec, TEST_SECRET);

    assert.deepEqual(
      await verify(body, nowSec, sig, { secret: TEST_SECRET, nowSec }),
      { ok: true },
    );
    assert.deepEqual(
      await verify(body, nowSec, sig, { secret: TEST_SECRET, nowSec: nowSec + 1 }),
      { ok: false, reason: 'replay' },
    );
  },
);
