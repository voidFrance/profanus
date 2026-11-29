/**
 * Ronda 09 — provas da cifra: nonces únicos, deteção de 1 bit, chave errada,
 * AAD (org/campo) e rotação de chave.
 * Corre: node --test tests/crypto.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import crypto from 'node:crypto';

import {
  aadFor,
  CIPHER_VERSION,
  decrypt,
  DecryptError,
  encrypt,
  keyringFromEnv,
  type Keyring,
} from '../lib/crypto.ts';

const KEY_A = crypto.randomBytes(32);
const KEY_B = crypto.randomBytes(32);
const ringA: Keyring = { current: KEY_A };

function flipBit(payload: string): string {
  const prefix = CIPHER_VERSION + '.';
  const raw = Buffer.from(payload.slice(prefix.length), 'base64');
  raw[raw.length - 1] = raw[raw.length - 1]! ^ 0x01;
  return prefix + raw.toString('base64');
}

test('200 cifragens usam 200 nonces distintos e decifram igual', () => {
  const aad = aadFor('org-1', 'smtp.password');
  const nonces = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const ct = encrypt('segredo-' + i, aad, ringA);
    nonces.add(ct.slice(0, 24));
    assert.equal(decrypt(ct, aad, ringA), 'segredo-' + i);
  }
  assert.equal(nonces.size, 200);
});

test('um bit alterado no ciphertext é rejeitado', () => {
  const aad = aadFor('org-1', 'api.key');
  const ct = encrypt('valor', aad, ringA);
  assert.throws(() => decrypt(flipBit(ct), aad, ringA), DecryptError);
});

test('chave errada falha alto', () => {
  const aad = aadFor('org-1', 'api.key');
  const ct = encrypt('valor', aad, ringA);
  assert.throws(() => decrypt(ct, aad, { current: KEY_B }), DecryptError);
});

test('AAD de outra org ou de outro campo não decifra', () => {
  const ct = encrypt('valor', aadFor('org-1', 'api.key'), ringA);
  assert.throws(() => decrypt(ct, aadFor('org-2', 'api.key'), ringA), DecryptError);
  assert.throws(() => decrypt(ct, aadFor('org-1', 'smtp.password'), ringA), DecryptError);
});

test('rotação: cifrado com a chave antiga decifra com a antiga em previous', () => {
  const aad = aadFor('org-1', 'api.key');
  const velho = encrypt('valor', aad, { current: KEY_A });
  const novo = encrypt('valor2', aad, { current: KEY_B });
  const ring: Keyring = { current: KEY_B, previous: KEY_A };
  assert.equal(decrypt(velho, aad, ring), 'valor');
  assert.equal(decrypt(novo, aad, ring), 'valor2');
  assert.throws(() => decrypt(velho, aad, { current: KEY_B }), DecryptError);
});

test('keyringFromEnv: aceita hex 64 e base64 44, recusa o resto', () => {
  const hex = KEY_A.toString('hex');
  const b64 = KEY_A.toString('base64');
  assert.equal(keyringFromEnv({ PROFANUS_KEY: hex }).current.length, 32);
  assert.equal(keyringFromEnv({ PROFANUS_KEY: b64 }).current.length, 32);
  assert.throws(() => keyringFromEnv({ PROFANUS_KEY: 'curta' }));
  assert.throws(() => keyringFromEnv({}));
  assert.throws(() => keyringFromEnv({ PROFANUS_KEY: hex, PROFANUS_KEY_PREVIOUS: 'zz' }));
});
