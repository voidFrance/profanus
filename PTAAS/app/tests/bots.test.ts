import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  budgetFor, classify, gate, headerBag, hostileCount, isApiClient, isHostile, markHostile, TRAP_PATH,
} from '../lib/bots.ts';
import { classOf } from '../lib/edge-limit.ts';

const BROWSER_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const BROWSER_HEADERS = {
  'accept': 'text/html,application/xhtml+xml',
  'accept-language': 'pt-BR,pt;q=0.9',
  'sec-fetch-site': 'same-origin',
  'sec-ch-ua': '"Chromium";v="141"',
  'cookie': '__Host-sess=abc',
};

test('classify: browser real -> human', () => {
  const c = classify(BROWSER_UA, BROWSER_HEADERS);
  assert.equal(c.verdict, 'human');
  assert.ok(c.score <= 35, 'score ' + c.score);
});

test('classify: GPTBot -> bot, familia ai', () => {
  const c = classify('Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot', {});
  assert.equal(c.verdict, 'bot');
  assert.equal(c.family, 'gptbot');
  assert.ok(c.score >= 60);
});

test('classify: Googlebot -> bot, familia de busca', () => {
  const c = classify('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', {});
  assert.equal(c.verdict, 'bot');
  assert.equal(c.family, 'googlebot');
});

test('classify: curl -> bot mesmo com cabecalhos de browser', () => {
  const c = classify('curl/8.5.0', BROWSER_HEADERS);
  assert.equal(c.verdict, 'bot');
  assert.equal(c.family, 'curl');
});

test('classify: UA de browser sem sinais -> unknown (nao se bloqueia por duvida)', () => {
  const c = classify('Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/141.0', {});
  assert.equal(c.verdict, 'unknown');
  assert.ok(c.score > 35 && c.score < 60, 'score ' + c.score);
});

test('budgetFor: integrador JSON leva 120, nao 30', () => {
  const c = classify('python-requests/2.32', { accept: 'application/json' });
  assert.equal(c.verdict, 'bot');
  assert.equal(budgetFor(c.verdict, false, isApiClient(c, { accept: 'application/json' })).max, 120);
  assert.equal(budgetFor(c.verdict, false, isApiClient(c, { accept: 'text/html' })).max, 30);
});

test('classify: headless chrome -> bot', () => {
  const c = classify('Mozilla/5.0 HeadlessChrome/141.0.0.0 Safari/537.36', {});
  assert.equal(c.verdict, 'bot');
  assert.equal(c.family, 'headless-chrome');
});

test('classify: UA de browser sem sinais -> unknown (nao se bloqueia por duvida)', () => {
  const c = classify('Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/141.0', {});
  assert.equal(c.verdict, 'unknown');
  assert.ok(c.score > 35 && c.score < 60, 'score ' + c.score);
});

test('budgetFor: humano > desconhecido > bot > hostil', () => {
  assert.deepEqual(budgetFor('human'), { max: 120, windowSec: 60 });
  assert.deepEqual(budgetFor('unknown'), { max: 60, windowSec: 60 });
  assert.deepEqual(budgetFor('bot'), { max: 30, windowSec: 60 });
  assert.deepEqual(budgetFor('human', true), { max: 6, windowSec: 60 });
});

test('honeypot: marca e expira', () => {
  const ip = '203.0.113.9';
  const now = 1_000_000;
  assert.equal(isHostile(ip, now), false);
  markHostile(ip, now);
  assert.equal(isHostile(ip, now + 1000), true);
  assert.equal(isHostile(ip, now + 60 * 60 * 1000 + 1), false);
  assert.ok(hostileCount() >= 0);
});

test('gate: /__trap -> trap', () => {
  const d = gate({ pathname: TRAP_PATH, method: 'GET', ip: '198.51.100.4', ua: BROWSER_UA, headers: BROWSER_HEADERS });
  assert.equal(d.action, 'trap');
});

test('gate: bot sem cookie em /api/assets -> 401', () => {
  const d = gate({
    pathname: '/api/assets', method: 'GET', ip: '198.51.100.5',
    ua: 'python-requests/2.32', headers: {},
  });
  assert.equal(d.action, 'deny');
  if (d.action === 'deny') {
    assert.equal(d.status, 401);
    assert.equal(d.reason, 'bot-sem-sessao');
  }
});

test('gate: bot com CHAVE DE API via headerBag passa (Bearer e sessao, sem cookie)', () => {
  const bag = headerBag(new Headers({
    authorization: 'Bearer pf_0123456789ab_abcdefghijklmnopqrstuvwxyz',
  }));
  const d = gate({
    pathname: '/api/assets', method: 'GET', ip: '198.51.100.5',
    ua: 'python-requests/2.32',
    headers: bag,
  });
  assert.equal(d.action, 'pass', 'chave de API nao pode ser barrada como bot sem sessao');
});

test('gate: bot com cookie falso ou __Host-sess vazio leva 401', () => {
  for (const cookie of ['foo=bar', '__Host-sess=', 'x__Host-sess=abc']) {
    const d = gate({
      pathname: '/api/assets', method: 'GET', ip: '198.51.100.6',
      ua: 'python-requests/2.32', headers: { cookie },
    });
    assert.equal(d.action, 'deny', `cookie falso deve ser recusado: ${cookie}`);
  }
});

test('gate: bot COM cookie passa com orcamento de bot', () => {
  const d = gate({
    pathname: '/api/assets', method: 'GET', ip: '198.51.100.6',
    ua: 'python-requests/2.32', headers: { cookie: '__Host-sess=x' },
  });
  assert.equal(d.action, 'pass');
  if (d.action === 'pass') assert.equal(d.limit.max, 30);
});

test('gate: humano em /dashboard -> 120/min', () => {
  const d = gate({ pathname: '/dashboard', method: 'GET', ip: '198.51.100.7', ua: BROWSER_UA, headers: BROWSER_HEADERS });
  assert.equal(d.action, 'pass');
  if (d.action === 'pass') assert.equal(d.limit.max, 120);
});

test('gate: IP hostil leva 6/min mesmo sendo humano', () => {
  const ip = '198.51.100.8';
  markHostile(ip);
  const d = gate({ pathname: '/dashboard', method: 'GET', ip, ua: BROWSER_UA, headers: BROWSER_HEADERS });
  assert.equal(d.action, 'pass');
  if (d.action === 'pass') assert.equal(d.limit.max, 6);
});

test('gate: /api/webhooks/ e isento do teto de bot (30/min)', () => {
  const d = gate({
    pathname: '/api/webhooks/abacatepay',
    method: 'POST',
    ip: '198.51.100.9',
    ua: 'curl/8.5.0',
    headers: {},
  });
  assert.equal(d.action, 'pass');
  if (d.action === 'pass') {
    assert.equal(d.limit.max, Number.MAX_SAFE_INTEGER);
    assert.notEqual(d.limit.max, 30);
  }
});

test('classOf: /api/webhooks/ cai na classe hmac (120/min)', () => {
  assert.deepEqual(classOf('/api/webhooks/abacatepay', 'POST'), { max: 120, windowSec: 60 });
});
