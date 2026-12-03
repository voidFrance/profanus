import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';

const hmacModulePath = '../lib/hmac.ts';
const { sign, verify, claimNonce } = (await import(hmacModulePath)) as typeof import('../lib/hmac');

const TEST_SECRET = 'test-hmac-secret-32-bytes-minimum-ok';
const NONCE = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
const opts = (nowSec: number) => ({ secret: TEST_SECRET, nowSec });

test('signs_ts_dot_nonce_dot_body', () => {
  const body = '{"a":1}';
  const expected = createHmac('sha256', TEST_SECRET).update(`1700000500.${NONCE}.${body}`).digest('hex');
  assert.equal(sign(body, 1_700_000_500, NONCE, TEST_SECRET), expected);
});

test('accepts_valid_signature_at_window_boundaries', async () => {
  const nowSec = 1_700_000_500;
  const body = JSON.stringify({ runId: 'run-1', stage: 'E0' });
  for (const ts of [nowSec, nowSec - 300, nowSec + 300]) {
    const sig = sign(body, ts, NONCE, TEST_SECRET);
    assert.deepEqual(await verify(body, ts, NONCE, `sha256=${sig}`, opts(nowSec)), { ok: true });
  }
  assert.deepEqual(
    await verify(Buffer.from(body), nowSec, NONCE, sign(body, nowSec, NONCE, TEST_SECRET), opts(nowSec)),
    { ok: true },
  );
});

test('rejects_timestamp_outside_window', async () => {
  const nowSec = 1_700_000_500;
  const body = '{}';
  for (const ts of [nowSec - 301, nowSec + 301]) {
    const sig = sign(body, ts, NONCE, TEST_SECRET);
    assert.deepEqual(await verify(body, ts, NONCE, sig, opts(nowSec)), { ok: false, reason: 'expired' });
  }
});

test('rejects_missing_nonce', async () => {
  const nowSec = 1_700_000_500;
  const sig = sign('{}', nowSec, NONCE, TEST_SECRET);
  assert.deepEqual(await verify('{}', nowSec, '', sig, opts(nowSec)), {
    ok: false,
    reason: 'missing_nonce',
  });
});

test('rejects_tampered_body_wrong_nonce_and_wrong_secret', async () => {
  const nowSec = 1_700_000_500;
  const sig = sign('{"a":1}', nowSec, NONCE, TEST_SECRET);
  const invalid = { ok: false, reason: 'invalid_signature' };
  assert.deepEqual(await verify('{"a":2}', nowSec, NONCE, sig, opts(nowSec)), invalid);
  assert.deepEqual(await verify('{"a":1}', nowSec, `${NONCE}0`, sig, opts(nowSec)), invalid);
  assert.deepEqual(
    await verify('{"a":1}', nowSec, NONCE, sig, { secret: 'another-secret-32-bytes-minimum-xx', nowSec }),
    invalid,
  );
  assert.deepEqual(await verify('{"a":1}', nowSec, NONCE, 'zz', opts(nowSec)), invalid);
});

test('uses_PROFANUS_HMAC_never_PROFANUS_KEY', async () => {
  const prev = { h: process.env.PROFANUS_HMAC, s: process.env.PROFANUS_HMAC_SECRET, k: process.env.PROFANUS_KEY };
  delete process.env.PROFANUS_HMAC_SECRET;
  process.env.PROFANUS_KEY = 'encryption-key-must-not-be-used-for-hmac';
  process.env.PROFANUS_HMAC = 'hmac-secret-from-env-example-1234567890';
  try {
    const nowSec = 1_700_003_000;
    const sig = sign('{}', nowSec, NONCE);
    assert.deepEqual(await verify('{}', nowSec, NONCE, sig, { nowSec }), { ok: true });
    const bySecretKey = sign('{}', nowSec, NONCE, process.env.PROFANUS_KEY);
    assert.deepEqual(await verify('{}', nowSec, NONCE, bySecretKey, { nowSec }), {
      ok: false,
      reason: 'invalid_signature',
    });
    delete process.env.PROFANUS_HMAC;
    assert.deepEqual(await verify('{}', nowSec, NONCE, sig, { nowSec }), {
      ok: false,
      reason: 'missing_secret',
    });
  } finally {
    for (const [name, v] of [['PROFANUS_HMAC', prev.h], ['PROFANUS_HMAC_SECRET', prev.s], ['PROFANUS_KEY', prev.k]] as const) {
      if (v !== undefined) process.env[name] = v;
      else delete process.env[name];
    }
  }
});

test(
  'claimNonce_fresh_then_idempotent_then_conflict_and_rolls_back_with_effect',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const { pool, db } = await import('../db/client.ts');
    const nonce = createHash('sha256').update(`hmac-test-${Date.now()}-${Math.random()}`).digest('hex');
    const rolledBack = createHash('sha256').update(`rb-${nonce}`).digest('hex');
    try {
      const results = await db.transaction(async (tx) => [
        await claimNonce(tx, nonce, 't', '{"a":1}'),
        await claimNonce(tx, nonce, 't', '{"a":1}'),
        await claimNonce(tx, nonce, 't', '{"a":2}'),
        await claimNonce(tx, nonce, 'outra-rota', '{"a":1}'),
      ]);
      assert.deepEqual(results, ['fresh', 'idempotent', 'conflict', 'conflict']);

      await assert.rejects(
        db.transaction(async (tx) => {
          assert.equal(await claimNonce(tx, rolledBack, 't', '{}'), 'fresh');
          throw new Error('effect failed');
        }),
        /effect failed/,
      );
      const left = await pool.query('SELECT 1 FROM hmac_nonces WHERE nonce = $1', [rolledBack]);
      assert.equal(left.rowCount, 0, 'a nonce claimed in a rolled-back tx must not persist');
    } finally {
      await pool.query('DELETE FROM hmac_nonces WHERE nonce = ANY($1)', [[nonce, rolledBack]]);
    }
  },
);
