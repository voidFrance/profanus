/**
 * Ronda 03 — autenticação e sessão. Testes que não precisam de base de dados.
 * Corre: node --test tests/security-auth.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';

import {
  ABSOLUTE_TTL_MS,
  buildSessionCookieOptions,
  generateSessionToken,
  hashPassword,
  hashSessionToken,
  isSessionValid,
  resolveClientIp,
  resolveSessionToken,
  SESSION_TOUCH_MS,
  verifyPassword,
} from '../lib/auth.ts';

const ARGON2 = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;
const DUMMY = '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// 1. entropia do token -------------------------------------------------------
test('token de sessão: 256 bits, base64url, sem colisões', () => {
  const tokens = new Set<string>();
  for (let i = 0; i < 1000; i++) tokens.add(generateSessionToken());
  assert.equal(tokens.size, 1000);
  for (const t of tokens) {
    assert.match(t, /^[A-Za-z0-9_-]+$/);
    assert.ok(t.length >= 43, 'base64url de 32 bytes tem 43 caracteres');
  }
});

// 2. armazenamento e comparação ------------------------------------------------
test('sessão guarda só sha256 do token (32 bytes) e é determinística', () => {
  const a = generateSessionToken();
  const b = generateSessionToken();
  const ha = hashSessionToken(a);
  assert.ok(Buffer.isBuffer(ha));
  assert.equal(ha.length, 32);
  assert.deepEqual(ha, hashSessionToken(a));
  assert.notDeepEqual(ha, hashSessionToken(b));
  assert.notEqual(ha.toString('utf8'), a, 'o token em claro não pode ser o que se guarda');
});

// 3. atributos do cookie -------------------------------------------------------
test('cookie __Host-sess: httpOnly, secure, sameSite lax, path /, sem domain', () => {
  const opts = buildSessionCookieOptions(new Date(0));
  assert.equal(opts.httpOnly, true);
  assert.equal(opts.secure, true);
  assert.equal(opts.sameSite, 'lax');
  assert.equal(opts.path, '/');
  assert.equal(Object.hasOwn(opts, 'domain'), false, 'domain anularia o prefixo __Host-');
  assert.ok(opts.expires instanceof Date);
});

// 4. validade ------------------------------------------------------------------
test('sessão inválida por revogação, por inatividade e por limite absoluto', () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const base = {
    expiresAt: new Date(now.getTime() + 60_000),
    absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_TTL_MS),
    revokedAt: null,
  };
  assert.equal(isSessionValid(base, now), true);
  assert.equal(isSessionValid({ ...base, revokedAt: now }, now), false);
  assert.equal(isSessionValid({ ...base, expiresAt: new Date(now.getTime() - 1) }, now), false);
  assert.equal(
    isSessionValid({ ...base, absoluteExpiresAt: new Date(now.getTime() - 1) }, now),
    false,
  );
});

// 5. resolução e throttling do last_seen ---------------------------------------
test('resolveSessionToken: sem token é null; inativa não toca; velha toca; revogada é null', async () => {
  const now = new Date('2026-11-28T12:00:00Z');
  const row = {
    sessionId: 's1',
    userId: 'u1',
    orgId: 'o1',
    email: 'a@b.c',
    role: 'owner',
    orgName: 'Org',
    orgSlug: 'org',
    expiresAt: new Date(now.getTime() + 60_000),
    absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_TTL_MS),
    revokedAt: null as Date | null,
    lastSeen: new Date(now.getTime() - 1000),
  };
  const touches: string[] = [];
  const deps = {
    findByTokenHash: async () => row,
    touchSession: async (id: string) => {
      touches.push(id);
    },
  };
  assert.equal(await resolveSessionToken(undefined, deps, now), null);
  const fresh = await resolveSessionToken('t', deps, now);
  assert.equal(fresh?.orgId, 'o1');
  assert.equal(touches.length, 0, 'last_seen recente não pode escrever na BD a cada pedido');

  row.lastSeen = new Date(now.getTime() - SESSION_TOUCH_MS - 1);
  await resolveSessionToken('t', deps, now);
  assert.deepEqual(touches, ['s1']);

  row.revokedAt = now;
  assert.equal(await resolveSessionToken('t', deps, now), null);
});

// 6. IP do cliente --------------------------------------------------------------
test('resolveClientIp: X-Real-IP manda; XFF usa o último salto (o do proxy)', () => {
  const req = (h: Record<string, string>) => new Request('https://x.test/', { headers: h });
  assert.equal(resolveClientIp(req({ 'x-real-ip': '203.0.113.7' })), '203.0.113.7');
  assert.equal(
    resolveClientIp(req({ 'x-forwarded-for': '1.2.3.4, 203.0.113.9' })),
    '203.0.113.9',
    'o primeiro salto é escrito pelo cliente: se fosse usado, rodar o cabeçalho furava o rate limit',
  );
  assert.equal(resolveClientIp(req({})), 'unknown');
  assert.equal(resolveClientIp(req({ 'x-real-ip': 'not-an-ip' })), 'unknown');
  assert.equal(
    resolveClientIp(req({ 'x-real-ip': '999.9.9.9', 'x-forwarded-for': '1.2.3.4, 203.0.113.9' })),
    '203.0.113.9',
  );
  assert.equal(resolveClientIp(req({ 'x-forwarded-for': 'spoofed' })), 'unknown');
});

// 7. Argon2id --------------------------------------------------------------------
test('Argon2id: parâmetros OWASP, roundtrip, custo real e paridade do hash falso', async () => {
  const real = await hashPassword('SenhaMuitoForte123');
  assert.match(real, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  assert.equal(await verifyPassword(real, 'SenhaMuitoForte123'), true);
  assert.equal(await verifyPassword(real, 'SenhaMuitoForte124'), false);

  const time = async (f: () => Promise<unknown>) => {
    const t0 = performance.now();
    await f().catch(() => undefined);
    return performance.now() - t0;
  };
  const tReal = await time(() => argon2Verify(real, 'errada'));
  const tDummy = await time(() => argon2Verify(DUMMY, 'errada'));

  assert.ok(tReal > 5, 'hash rápido de mais: a memória do Argon2id não está a ser aplicada');
  assert.ok(tDummy > 5, 'o hash falso do login não corre o KDF: e-mail inexistente responde mais depressa');
  assert.ok(
    Math.abs(tReal - tDummy) < 60,
    'diferença de tempo entre e-mail real e inexistente: ' + Math.abs(tReal - tDummy).toFixed(1) + ' ms',
  );
  // hash directo com os mesmos parâmetros, para provar que os do código são os OWASP
  const direct = await argon2Hash('x'.repeat(12), ARGON2);
  assert.match(direct, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
});

// 8. o hash da password nunca sai numa resposta -------------------------------
test('nenhuma rota de auth devolve password_hash no JSON', () => {
  const dir = 'app/api/auth';
  const files = readdirSync(dir, { recursive: true } as never)
    .map(String)
    .filter((f) => f.endsWith('route.ts'));
  assert.ok(files.length >= 4);

  // Pega cada NextResponse.json( ... ) com chavetas equilibradas e procura o hash lá dentro.
  const payloads = (src: string): string[] => {
    const out: string[] = [];
    let i = src.indexOf('NextResponse.json(');
    while (i !== -1) {
      let depth = 0;
      let j = i + 'NextResponse.json('.length;
      for (; j < src.length; j++) {
        const c = src[j];
        if (c === '(') depth++;
        else if (c === ')') {
          if (depth === 0) break;
          depth--;
        }
      }
      out.push(src.slice(i, j + 1));
      i = src.indexOf('NextResponse.json(', j);
    }
    return out;
  };

  for (const f of files) {
    const src = readFileSync(dir + '/' + f, 'utf8');
    for (const payload of payloads(src)) {
      assert.equal(
        /passwordHash|password_hash/.test(payload),
        false,
        f + ' devolve o hash da password: ' + payload.slice(0, 80),
      );
    }
  }
});
