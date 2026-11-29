import assert from 'node:assert/strict';
import test from 'node:test';

const rateLimitModulePath = '../lib/ratelimit.ts';
const {
  clearRateLimitMemoryStore,
  getClientIp,
  limit,
  limitIpAndUser,
  limitLoginEmail,
  limitLoginIp,
  rateLimitExceededResponse,
  retryAfterSeconds,
} = (await import(rateLimitModulePath)) as typeof import('../lib/ratelimit');

test('sliding window allows up to max, blocks overflow, and slides cleanly as old hits expire', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const t0 = 1_700_000_000_000;
    const key = 'test:sliding:user:1';

    const r1 = await limit(key, 3, 60, new Date(t0));
    assert.equal(r1.ok, true);
    assert.equal(r1.remaining, 2);
    assert.equal(r1.resetAt.getTime(), t0 + 60_000);

    const r2 = await limit(key, 3, 60, new Date(t0 + 20_000));
    assert.equal(r2.ok, true);
    assert.equal(r2.remaining, 1);
    assert.equal(r2.resetAt.getTime(), t0 + 60_000);

    const r3 = await limit(key, 3, 60, new Date(t0 + 40_000));
    assert.equal(r3.ok, true);
    assert.equal(r3.remaining, 0);
    assert.equal(r3.resetAt.getTime(), t0 + 60_000);

    // 4th hit at t+50s must be rejected and must NOT extend the sliding window
    const blocked = await limit(key, 3, 60, new Date(t0 + 50_000));
    assert.equal(blocked.ok, false);
    assert.equal(blocked.remaining, 0);
    assert.equal(blocked.resetAt.getTime(), t0 + 60_000);
    assert.equal(retryAfterSeconds(blocked.resetAt, new Date(t0 + 50_000)), 10);

    // At t+60s exact cutoff, first hit (t0) has expired (cutoff = t0),
    // leaving hits at t0+20s and t0+40s -> 1 slot opens.
    const slid1 = await limit(key, 3, 60, new Date(t0 + 60_000));
    assert.equal(slid1.ok, true);
    assert.equal(slid1.remaining, 0);
    assert.equal(slid1.resetAt.getTime(), t0 + 20_000 + 60_000);

    // At t+65s, still 3 hits active (t+20, t+40, t+60) -> blocked again
    const blocked2 = await limit(key, 3, 60, new Date(t0 + 65_000));
    assert.equal(blocked2.ok, false);
    assert.equal(blocked2.resetAt.getTime(), t0 + 80_000);

    // At t+105s, hits at t+20 and t+40 both expired, only t+60 remains -> 2 slots open
    const slid2 = await limit(key, 3, 60, new Date(t0 + 105_000));
    assert.equal(slid2.ok, true);
    assert.equal(slid2.remaining, 1);
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test('limitIpAndUser enforces both IP and user limits and builds 429 with Retry-After', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const now = new Date(1_700_000_100_000);

    // User 1 makes 2 requests from IP A (userMax=2, ipMax=3)
    const a1 = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.10',
      userId: 'user-1',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now,
    });
    assert.equal(a1.ok, true);

    const a2 = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.10',
      userId: 'user-1',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now: new Date(now.getTime() + 5_000),
    });
    assert.equal(a2.ok, true);

    // User 1 blocked on 3rd request even from a different IP
    const userBlocked = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.99',
      userId: 'user-1',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now: new Date(now.getTime() + 10_000),
    });
    assert.equal(userBlocked.ok, false);
    assert.equal(userBlocked.remaining, 0);

    const res429 = rateLimitExceededResponse(
      userBlocked.resetAt,
      new Date(now.getTime() + 10_000),
    );
    assert.equal(res429.status, 429);
    assert.equal(res429.headers.get('retry-after'), '50');

    // User 1 blocked on 3rd request from IP A too — and must NOT consume IP A's quota!
    const userBlockedSameIp = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.10',
      userId: 'user-1',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now: new Date(now.getTime() + 11_000),
    });
    assert.equal(userBlockedSameIp.ok, false);

    // User 2 from IP A can take the 3rd IP slot, then 4th from IP A is blocked by IP limit
    const b1 = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.10',
      userId: 'user-2',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now: new Date(now.getTime() + 12_000),
    });
    assert.equal(b1.ok, true);

    const ipBlocked = await limitIpAndUser({
      scope: 'assets:create',
      ip: '203.0.113.10',
      userId: 'user-3',
      ipMax: 3,
      userMax: 2,
      windowSec: 60,
      now: new Date(now.getTime() + 15_000),
    });
    assert.equal(ipBlocked.ok, false);

    const req = new Request('http://localhost/api/assets', {
      headers: { 'x-forwarded-for': '198.51.100.4, 10.0.0.1' },
    });
    assert.equal(getClientIp(req), '10.0.0.1');
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});

test(
  'Postgres sliding window rate limit enforces max, slides over time, and returns Retry-After',
  { skip: !process.env.DATABASE_URL ? 'DATABASE_URL not set' : false },
  async () => {
    const key = `test:pg:slide:${Date.now()}`;
    const t0 = new Date(1_700_100_000_000);

    const r1 = await limit(key, 2, 30, t0);
    assert.equal(r1.ok, true);
    assert.equal(r1.remaining, 1);

    const r2 = await limit(key, 2, 30, new Date(t0.getTime() + 10_000));
    assert.equal(r2.ok, true);
    assert.equal(r2.remaining, 0);

    const blocked = await limit(key, 2, 30, new Date(t0.getTime() + 20_000));
    assert.equal(blocked.ok, false);
    assert.equal(blocked.remaining, 0);
    const res429 = rateLimitExceededResponse(blocked.resetAt, new Date(t0.getTime() + 20_000));
    assert.equal(res429.status, 429);
    assert.equal(res429.headers.get('retry-after'), '10');

    // At t0+30s, first hit expires -> 1 slot opens
    const slid = await limit(key, 2, 30, new Date(t0.getTime() + 30_000));
    assert.equal(slid.ok, true);
    assert.equal(slid.remaining, 0);
  },
);

test('login rate limits enforce IP and case-normalized email budgets with 429 Retry-After', async () => {
  const prevDbUrl = process.env.DATABASE_URL;
  delete process.env.DATABASE_URL;
  clearRateLimitMemoryStore();

  try {
    const now = new Date(1_700_000_200_000);
    const ip = '198.51.100.42';

    // Email limit normalizes case + whitespace (10/15m default)
    for (let i = 0; i < 10; i++) {
      const emailVariant = i % 2 === 0 ? 'Alice@Example.COM ' : 'alice@example.com';
      const res = await limitLoginEmail(emailVariant, new Date(now.getTime() + i * 1000));
      assert.equal(res.ok, true);
    }

    const emailBlocked = await limitLoginEmail('ALICE@example.com', new Date(now.getTime() + 15_000));
    assert.equal(emailBlocked.ok, false);
    assert.equal(emailBlocked.remaining, 0);

    const res429 = rateLimitExceededResponse(
      emailBlocked.resetAt,
      new Date(now.getTime() + 15_000),
    );
    assert.equal(res429.status, 429);
    assert.ok(Number(res429.headers.get('retry-after')) >= 1);

    // IP limit enforces 20/15m across distinct emails
    for (let i = 0; i < 20; i++) {
      const res = await limitLoginIp(ip, new Date(now.getTime() + i * 1000));
      assert.equal(res.ok, true);
    }

    const ipBlocked = await limitLoginIp(ip, new Date(now.getTime() + 25_000));
    assert.equal(ipBlocked.ok, false);
    assert.equal(ipBlocked.remaining, 0);
  } finally {
    if (prevDbUrl !== undefined) {
      process.env.DATABASE_URL = prevDbUrl;
    }
    clearRateLimitMemoryStore();
  }
});
