// Helpers partilhados pelos testes das rotas /api/internal/* do operador.
// Sem BD: o anti-replay do HMAC usa o store em memória (DATABASE_URL apagado no processo).
import {
  HMAC_NONCE_HEADER,
  HMAC_SIG_HEADER,
  HMAC_TS_HEADER,
  sign,
} from '../lib/hmac.ts';

export const TEST_HMAC_SECRET = 'operator-test-hmac-secret-0123456789abcdef';

export function useMemoryHmac(): void {
  delete process.env.DATABASE_URL;
  delete process.env.PROFANUS_HMAC_SECRET;
  process.env.PROFANUS_HMAC = TEST_HMAC_SECRET;
}

let tsCursor = Math.floor(Date.now() / 1000) - 280;
let nonceCursor = 0;
export function nextTs(): number {
  tsCursor += 1;
  return tsCursor;
}

export interface SignedRequestOptions {
  /** null = sem header de assinatura; string = assinatura literal. */
  sig?: string | null | undefined;
  ts?: number | undefined;
  nonce?: string | undefined;
  secret?: string | undefined;
  headers?: Record<string, string> | undefined;
}

export function signedRequest(path: string, body: unknown, options: SignedRequestOptions = {}): Request {
  const raw = JSON.stringify(body);
  const ts = options.ts ?? nextTs();
  nonceCursor += 1;
  const nonce = options.nonce ?? `test-nonce-${ts}-${nonceCursor}`;
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    ...(options.headers ?? {}),
  };
  headers[HMAC_TS_HEADER] = String(ts);
  headers[HMAC_NONCE_HEADER] = nonce;
  if (options.sig !== null) {
    headers[HMAC_SIG_HEADER] = options.sig ?? sign(raw, ts, nonce, options.secret ?? TEST_HMAC_SECRET);
  }
  return new Request(`http://127.0.0.1:3000${path}`, { method: 'POST', headers, body: raw });
}