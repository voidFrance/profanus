/**
 * Iscos: o atacante tem de sair marcado e com uma fuga falsa na mao.
 *
 * O que este teste prende: (1) os caminhos que um scanner tenta primeiro sao
 * armadilha, nao 404; (2) o canario e estavel por (ip, dia, caminho) — se mudasse
 * a cada pedido, a isca nao seria crivel; (3) o tarpit fica dentro da faixa;
 * (4) robots/well-known respondem mesmo com o IP hostil; (5) o tier nao vaza.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { NextRequest } = (await import('next/server')) as typeof import('next/server');
const { canaryFor, isLimitExempt, tarpitFor, trapFor } = (await import(
  '../lib/deception.ts'
)) as typeof import('../lib/deception');
const { middleware } = (await import('../middleware.ts')) as typeof import('../middleware');

test('os iscos cobrem o que um scanner tenta primeiro', () => {
  for (const path of ['/.env', '/.git/config', '/.aws/credentials', '/wp-login.php', '/wp-config.php', '/api/v1/users']) {
    const trap = trapFor(path);
    assert.ok(trap, 'sem isco para ' + path);
    assert.ok(trap.body('ABCDEFGHIJKLMNOP').length > 20);
  }
  assert.equal(trapFor('/precos'), null);
  assert.equal(trapFor('/.well-known/security.txt'), null);
});

test('o canario diz quem o copiou, e e estavel dentro do dia', () => {
  const a = canaryFor('203.0.113.7', '/.env', '2026-12-03');
  assert.equal(a, canaryFor('203.0.113.7', '/.env', '2026-12-03'));
  assert.notEqual(a, canaryFor('203.0.113.8', '/.env', '2026-12-03'));
  assert.notEqual(a, canaryFor('203.0.113.7', '/.env', '2026-12-04'));
  assert.match(a, /^[A-Z2-7]{16}$/);
});

test('o tarpit e curto e nao prende o worker', () => {
  for (const ip of ['1.2.3.4', '5.6.7.8', 'unknown']) {
    const ms = tarpitFor('/.env', ip);
    assert.ok(ms >= 1200 && ms <= 2600, String(ms));
  }
});

test('robots e well-known nao dependem do tier', () => {
  for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt', '/.well-known/security.txt', '/.well-known/anything']) {
    assert.ok(isLimitExempt(path), path);
  }
  assert.equal(isLimitExempt('/api/keys'), false);
  assert.equal(isLimitExempt('/dashboard'), false);
});

test('HEAD nao e config e os iscos nao carregam identidade real', () => {
  const canary = 'ABCDEFGHIJKLMNOP';
  const head = trapFor('/.git/HEAD');
  const config = trapFor('/.git/config');
  const users = trapFor('/api/users');
  assert.ok(head && config && users);
  assert.equal(head.name, 'git-head');
  assert.match(head.contentType, /^text\/plain/);
  assert.equal(head.body(canary), 'ref: refs/heads/main\n');
  assert.equal(head.body(canary).includes('[remote "origin"]'), false);
  const cfg = config.body(canary);
  assert.equal(cfg.includes('voidFrance/profanus'), false);
  assert.equal(cfg.includes('deploy@profanus.com.br'), false);
  assert.match(cfg, /git@github\.com:profanus-canary\/deploy-mirror\.git/);
  assert.match(cfg, /email = deploy@profanus-canary\.invalid/);
  const body = users.body(canary);
  assert.equal(body.includes('matheus@'), false);
  assert.deepEqual(JSON.parse(body), [
    { id: 1, email: 'ops-abcdef@profanus.com.br', role: 'owner', org: 'profanus', token_hint: 'ABCDEF' },
    { id: 2, email: 'noc-ghijkl@profanus.com.br', role: 'admin', org: 'profanus' },
    { id: 3, email: 'audit-klmnop@profanus.com.br', role: 'member', org: 'profanus' },
  ]);
});

test('GET /.env devolve fuga plausivel e marca o IP', async () => {
  const req = new NextRequest('https://app.profanus.test/.env');
  const res = await middleware(req);
  const body = await res.text();
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/plain/);
  assert.match(body, /AWS_ACCESS_KEY_ID=AKIA[A-Z2-7]{16}/);
  assert.match(body, /STRIPE_SECRET_KEY=sk_live_/);
  // A armadilha nao se anuncia.
  assert.equal(res.headers.get('x-trap'), null);
  assert.equal(res.headers.get('x-ratelimit-tier'), null);
});

test('a pagina normal nao e isca e nao vaza o tier', async () => {
  const res = await middleware(new NextRequest('https://app.profanus.test/precos'));
  assert.ok((res.headers.get('content-security-policy') ?? '').includes("frame-ancestors 'none'"));
  assert.equal(res.headers.get('x-ratelimit-tier'), null);
});
