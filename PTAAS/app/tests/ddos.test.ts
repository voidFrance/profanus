import { test } from 'node:test';
import assert from 'node:assert/strict';

import { getClientIp, limit, retryAfterSeconds, MEMORY_MAX_KEYS } from '../lib/ratelimit.ts';
import { classOf, take } from '../lib/edge-limit.ts';

test('getClientIp usa o ÚLTIMO salto do X-Forwarded-For (o que o proxy escreve)', () => {
  const req = new Request('http://x/', { headers: { 'x-forwarded-for': '1.1.1.1, 10.0.0.7' } });
  assert.equal(getClientIp(req), '10.0.0.7');
});

test('getClientIp prefere x-real-ip (do proxy) ao XFF', () => {
  const req = new Request('http://x/', { headers: { 'x-real-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1' } });
  assert.equal(getClientIp(req), '9.9.9.9');
});

test('janela deslizante em memória: o (max+1)-ésimo pedido falha e o reset é positivo', async () => {
  let n = 0;
  for (n = 0; n < 3; n += 1) {
    const r = await limit(`t:${Math.random()}`, 3, 60);
    assert.equal(r.ok, true);
  }
  const key = `t:janela:${Math.random()}`;
  for (let i = 0; i < 3; i += 1) assert.equal((await limit(key, 3, 60)).ok, true);
  const blocked = await limit(key, 3, 60);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(retryAfterSeconds(blocked.resetAt) >= 1);
});

test('o store em memória tem teto (senão é Memory DoS por rotação de IP)', async () => {
  assert.ok(MEMORY_MAX_KEYS > 100 && MEMORY_MAX_KEYS <= 100_000);
});

test('classOf separa login, hmac, escrita, api e página', () => {
  assert.equal(classOf('/api/auth/login', 'POST').max, 20);
  assert.equal(classOf('/api/auth/register', 'POST').max, 20);
  assert.equal(classOf('/api/internal/run-callback', 'POST').max, 120);
  assert.equal(classOf('/api/assets', 'POST').max, 60);
  assert.equal(classOf('/api/assets', 'GET').max, 240);
  assert.equal(classOf('/dashboard', 'GET').max, 120);
});

test('o balde do edge bloqueia acima do máximo e devolve remaining 0', () => {
  const cfg = { max: 3, windowSec: 60 };
  const key = `edge:${Math.random()}`;
  assert.equal(take(key, cfg).ok, true);
  assert.equal(take(key, cfg).ok, true);
  const third = take(key, cfg);
  assert.equal(third.ok, true);
  assert.equal(third.remaining, 0);
  const fourth = take(key, cfg);
  assert.equal(fourth.ok, false);
  assert.ok(fourth.resetIn >= 1);
});
