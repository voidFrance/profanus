// Ronda 12 — o log de seguranca nao pode ser forjavel (CWE-117) nem silencioso (A09:2025).
import assert from 'node:assert/strict';
import test from 'node:test';
import { countersSnapshot, resetSecCounters, sanitize, secLog } from '../lib/security-log.ts';

function capture(fn: () => void): string[] {
  const lines: string[] = [];
  const original = console.warn;
  console.warn = (msg?: unknown) => {
    lines.push(String(msg));
  };
  try {
    fn();
  } finally {
    console.warn = original;
  }
  return lines;
}

test('sanitize mata CRLF, controlo e corta tamanho', () => {
  assert.equal(sanitize('a\r\nb'), 'a  b');
  assert.equal(sanitize('x\u0000y\u001bz'), 'x y z');
  assert.equal(sanitize('a'.repeat(500)).length, 200);
  assert.equal(sanitize(undefined), '');
  assert.equal(sanitize(42), '42');
});

test('secLog escreve UMA linha JSON e conta', () => {
  resetSecCounters();
  const lines = capture(() => {
    secLog({ ev: 'rate_limit', ip: '203.0.113.9', route: '/api/auth/login', status: 429, tier: 'human' });
    secLog({ ev: 'rate_limit', ip: '203.0.113.9', route: '/api/auth/login', status: 429, tier: 'human' });
  });
  assert.equal(lines.length, 2);
  assert.equal(lines[0]!.includes('\n'), false, 'sem CRLF dentro da linha');
  const parsed = JSON.parse(lines[0]!.replace('[sec] ', ''));
  assert.equal(parsed.ev, 'rate_limit');
  assert.equal(parsed.status, 429);
  assert.deepEqual(countersSnapshot(), { 'rate_limit:429': 2 });
});

test('injecao de log fica inofensiva', () => {
  resetSecCounters();
  const lines = capture(() => {
    secLog({ ev: 'trap', ip: '1.1.1.1\n[sec] {"ev":"fake"}', route: '/__trap' });
  });
  assert.equal(lines[0]!.split('\n').length, 1);
  assert.equal(lines[0]!.includes('fake'), true);
  assert.equal(JSON.parse(lines[0]!.replace('[sec] ', '')).ev, 'trap');
});

test('secLog redige token do portal em /p/<token> para todos os eventos', () => {
  const tok = 'v1.eyJvIjoiYWFhIn0.SECRET';
  const lines = capture(() => {
    secLog({ ev: 'trap', route: `/p/${tok}` });
    secLog({ ev: 'bad_host', route: `/p/${tok}/report` });
    secLog({ ev: 'rate_limit', route: `//p/${tok}?x=1` });
  });
  assert.equal(lines.length, 3);
  for (const line of lines) {
    assert.equal(line.includes(tok), false);
    assert.equal(JSON.parse(line.replace('[sec] ', '')).route, '/p/[redacted]');
  }
});
