/**
 * Ronda 09 — a cadeia de auditoria tem de usar JSON canónico (ordem de chaves
 * estável), senão dois payloads equivalentes dão hashes diferentes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';

import { canonicalJson, computeAuditHash, GENESIS_HASH } from '../lib/audit.ts';

test('ordem de chaves não muda o hash', () => {
  const a = { action: 'asset.create', actorId: 'u1', orgId: 'o1', payload: { b: 2, a: 1 } };
  const b = { payload: { a: 1, b: 2 }, orgId: 'o1', actorId: 'u1', action: 'asset.create' };
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.equal(
    computeAuditHash(GENESIS_HASH, canonicalJson(a)).toString('hex'),
    computeAuditHash(GENESIS_HASH, canonicalJson(b)).toString('hex'),
  );
  // JSON.stringify simples NÃO é canónico — é a razão de existir esta função
  assert.notEqual(JSON.stringify(a), JSON.stringify(b));
});

test('aninhado e array também são estáveis', () => {
  const a = { x: [{ p: 1, q: 2 }, { z: [3, 4] }], y: null };
  const b = { y: null, x: [{ q: 2, p: 1 }, { z: [3, 4] }] };
  assert.equal(canonicalJson(a), canonicalJson(b));
});

test('um byte diferente no payload quebra a cadeia', () => {
  const base = { action: 'x', actorId: 'u1', orgId: 'o1', payload: { n: 1 } };
  const evil = { action: 'x', actorId: 'u1', orgId: 'o1', payload: { n: 2 } };
  const h1 = crypto.createHash('sha256').update(computeAuditHash(GENESIS_HASH, canonicalJson(base))).digest('hex');
  const h2 = crypto.createHash('sha256').update(computeAuditHash(GENESIS_HASH, canonicalJson(evil))).digest('hex');
  assert.notEqual(h1, h2);
});
