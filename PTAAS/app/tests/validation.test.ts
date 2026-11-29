import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BodyTooLargeError,
  InvalidBodyError,
  MAX_JSON_DEPTH,
  safeName,
  UnsupportedMediaTypeError,
  bodyErrorResponse,
  readJson,
  readText,
} from '../lib/limits.ts';

function reqWith(body: string | Uint8Array, headers: Record<string, string> = {}): Request {
  return new Request('http://local.test/api', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : new Uint8Array(body),
  });
}

function jsonReq(payload: unknown, declared?: number): Request {
  const text = JSON.stringify(payload);
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (declared !== undefined) headers['content-length'] = String(declared);
  return reqWith(text, headers);
}

test('Content-Length acima do cap falha antes de ler', async () => {
  const req = jsonReq({ a: 1 }, 9_999_999);
  await assert.rejects(() => readJson(req, 1024), BodyTooLargeError);
});

test('corpo sem Content-Length e cortado no streaming', async () => {
  const big = 'x'.repeat(5 * 1024 * 1024);
  const req = new Request('http://local.test/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(JSON.stringify({ big })));
        controller.close();
      },
    }),
    // @ts-expect-error duplex obrigatorio em Node para streams
    duplex: 'half',
  });
  await assert.rejects(() => readText(req, 1024), BodyTooLargeError);
});

test('content-type errado devolve 415', async () => {
  const req = reqWith('{"a":1}', { 'content-type': 'text/plain' });
  await assert.rejects(() => readJson(req, 1024), UnsupportedMediaTypeError);
  const res = bodyErrorResponse(new UnsupportedMediaTypeError('text/plain'));
  assert.equal(res?.status, 415);
});

test('JSON com profundidade excessiva e recusado', async () => {
  let payload: unknown = 'fim';
  for (let i = 0; i < MAX_JSON_DEPTH + 2; i += 1) payload = { n: payload };
  await assert.rejects(() => readJson(jsonReq(payload), 64 * 1024), InvalidBodyError);
});

test('JSON com demasiadas chaves e recusado', async () => {
  const wide: Record<string, number> = {};
  for (let i = 0; i < 1500; i += 1) wide['k' + i] = i;
  await assert.rejects(() => readJson(jsonReq(wide), 64 * 1024), InvalidBodyError);
});

test('JSON valido dentro do cap passa', async () => {
  const parsed = await readJson(jsonReq({ kind: 'domain', value: 'exemplo.com' }), 4096);
  assert.deepEqual(parsed, { kind: 'domain', value: 'exemplo.com' });
});

test('413 e 400 com o corpo certo', () => {
  const tooBig = bodyErrorResponse(new BodyTooLargeError(10));
  assert.equal(tooBig?.status, 413);
  const bad = bodyErrorResponse(new InvalidBodyError('Invalid JSON body'));
  assert.equal(bad?.status, 400);
});

test('path traversal: nomes vindos do cliente nunca saem do workdir', () => {
  assert.equal(safeName('../../etc/passwd'), 'passwd');
  assert.equal(safeName('..\\..\\windows\\system32'), 'system32');
  assert.equal(safeName('/abs/path/relatorio.md'), 'relatorio.md');
  assert.equal(safeName('..'), 'item');
  assert.equal(safeName('achado F-01: xss.md'), 'achado_F-01__xss.md');
  assert.ok(!safeName('a/../../b').includes('/'));
});
