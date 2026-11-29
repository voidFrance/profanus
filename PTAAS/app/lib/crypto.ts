/**
 * Ronda 09 — cifra autenticada de segredos (AES-256-GCM).
 *
 * Formato guardado: v1.<base64(nonce|ct|tag)> — nonce 12 B, tag 16 B.
 * AAD liga o segredo à org e ao campo: um ciphertext movido de campo ou de org
 * não decifra.
 */
import crypto from 'node:crypto';

export const CIPHER_VERSION = 'v1';
export const NONCE_BYTES = 12;
export const TAG_BYTES = 16;
export const KEY_BYTES = 32;

export class CryptoConfigError extends Error {}
export class DecryptError extends Error {}

export interface Keyring {
  current: Buffer;
  previous?: Buffer | undefined;
}

function parseKey(raw: string, which: string): Buffer {
  const t = raw.trim();
  const buf = /^[0-9a-fA-F]{64}$/.test(t) ? Buffer.from(t, 'hex') : Buffer.from(t, 'base64');
  if (buf.length !== KEY_BYTES) {
    throw new CryptoConfigError(which + ' must decode to 32 bytes, got ' + buf.length);
  }
  return buf;
}

export function keyringFromEnv(env: Record<string, string | undefined> = process.env): Keyring {
  const cur = env.PROFANUS_KEY ?? '';
  if (!cur.trim()) throw new CryptoConfigError('PROFANUS_KEY is not configured');
  const prev = env.PROFANUS_KEY_PREVIOUS ?? '';
  return {
    current: parseKey(cur, 'PROFANUS_KEY'),
    previous: prev.trim() ? parseKey(prev, 'PROFANUS_KEY_PREVIOUS') : undefined,
  };
}

export function aadFor(orgId: string, field: string): Buffer {
  if (!orgId || !field) throw new CryptoConfigError('aad needs orgId and field');
  return Buffer.from('profanus:' + CIPHER_VERSION + ':' + orgId + ':' + field, 'utf8');
}

export function encrypt(plaintext: string | Buffer, aad: Buffer, keyring: Keyring): string {
  const nonce = crypto.randomBytes(NONCE_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyring.current, nonce, { authTagLength: TAG_BYTES });
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(Buffer.from(plaintext)), cipher.final()]);
  const tag = cipher.getAuthTag();
  return CIPHER_VERSION + '.' + Buffer.concat([nonce, ct, tag]).toString('base64');
}

function open(payload: string, aad: Buffer, key: Buffer): string {
  const prefix = CIPHER_VERSION + '.';
  if (!payload.startsWith(prefix)) throw new DecryptError('unknown cipher version');
  const raw = Buffer.from(payload.slice(prefix.length), 'base64');
  if (raw.length < NONCE_BYTES + TAG_BYTES + 1) throw new DecryptError('ciphertext too short');
  const nonce = raw.subarray(0, NONCE_BYTES);
  const tag = raw.subarray(raw.length - TAG_BYTES);
  const ct = raw.subarray(NONCE_BYTES, raw.length - TAG_BYTES);
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, nonce, { authTagLength: TAG_BYTES });
    d.setAAD(aad);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  } catch {
    throw new DecryptError('authentication failed');
  }
}

export function decrypt(payload: string, aad: Buffer, keyring: Keyring): string {
  try {
    return open(payload, aad, keyring.current);
  } catch (err) {
    if (err instanceof DecryptError && keyring.previous) return open(payload, aad, keyring.previous);
    throw err;
  }
}
