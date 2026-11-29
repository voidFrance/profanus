import assert from 'node:assert/strict';
import test from 'node:test';
import { z } from 'zod';

const csrfModulePath = '../lib/csrf.ts';
const cspModulePath = '../lib/csp.ts';
const validateModulePath = '../lib/validate.ts';
const auditModulePath = '../lib/audit.ts';

const {
  assertSameOrigin,
  CsrfError,
  doubleSubmit,
  generateCsrfToken,
  requireCsrf,
} = (await import(csrfModulePath)) as typeof import('../lib/csrf');
const { buildCspHeader, generateNonce } = (await import(
  cspModulePath
)) as typeof import('../lib/csp');
const { parseBody, parseParams, parseQuery } = (await import(
  validateModulePath
)) as typeof import('../lib/validate');
const {
  canonicalJson,
  computeAuditHash,
  GENESIS_HASH,
  verifyAuditRecords,
} = (await import(auditModulePath)) as typeof import('../lib/audit');

test('assertSameOrigin allows same-origin and rejects cross-origin with 403', () => {
  const sameOriginReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { origin: 'https://app.profanus.test' },
  });
  assert.doesNotThrow(() => assertSameOrigin(sameOriginReq));

  const crossOriginReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { origin: 'https://evil.attacker.test' },
  });
  assert.throws(
    () => assertSameOrigin(crossOriginReq),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );

  const nullOriginReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { origin: 'null' },
  });
  assert.throws(
    () => assertSameOrigin(nullOriginReq),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );

  const secFetchSameReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { 'sec-fetch-site': 'same-origin' },
  });
  assert.doesNotThrow(() => assertSameOrigin(secFetchSameReq));

  const secFetchCrossReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: {
      origin: 'https://app.profanus.test',
      'sec-fetch-site': 'cross-site',
    },
  });
  assert.throws(
    () => assertSameOrigin(secFetchCrossReq),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );

  const forwardedReq = new Request('http://127.0.0.1:3000/api/assets', {
    method: 'POST',
    headers: {
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'panel.profanus.io',
      origin: 'https://panel.profanus.io',
    },
  });
  assert.doesNotThrow(() => assertSameOrigin(forwardedReq));
});

test('doubleSubmit and requireCsrf enforce token equality for non-Origin writes', () => {
  const token = generateCsrfToken();

  const validDoubleSubmit = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { 'x-csrf-token': token },
  });
  assert.doesNotThrow(() => doubleSubmit(validDoubleSubmit, token));
  assert.doesNotThrow(() => requireCsrf(validDoubleSubmit, token));

  const mismatchedDoubleSubmit = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: { 'x-csrf-token': `${token}tampered` },
  });
  assert.throws(
    () => doubleSubmit(mismatchedDoubleSubmit, token),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );

  // Even with a matching double-submit token, cross-origin Origin must still fail with 403
  const crossOriginWithToken = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: {
      origin: 'https://evil.example',
      'x-csrf-token': token,
    },
  });
  assert.throws(
    () => requireCsrf(crossOriginWithToken, token),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );

  // Malformed percent-encoding in cookie header must fail closed with 403 CsrfError, not 500 URIError
  const malformedCookieReq = new Request('https://app.profanus.test/api/assets', {
    method: 'POST',
    headers: {
      cookie: '__Host-csrf=%E0%A4%A',
      'x-csrf-token': token,
    },
  });
  assert.throws(
    () => requireCsrf(malformedCookieReq),
    (err: unknown) => err instanceof CsrfError && err.status === 403,
  );
});

test('CSP nonce and policy directives exclude unsafe-eval', () => {
  const nonce = generateNonce();
  const decoded = Buffer.from(nonce, 'base64').toString('utf8');
  assert.match(
    decoded,
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  );

  const csp = buildCspHeader(nonce);
  assert.ok(csp.includes("default-src 'self'"));
  assert.ok(csp.includes(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`));
  assert.ok(csp.includes("style-src 'self' 'unsafe-inline'"));
  assert.ok(csp.includes("img-src 'self' data:"));
  assert.ok(csp.includes("connect-src 'self'"));
  assert.ok(csp.includes("frame-ancestors 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(csp.includes("base-uri 'none'"));
  assert.ok(csp.includes("form-action 'self'"));
  assert.equal(csp.includes('unsafe-eval'), false);
});

test('validate helpers return 400 {field, message} and never echo rejected values', async () => {
  const secretValue = 'SENSITIVE_UNTRUSTED_TOKEN_XYZ';

  const badBodyReq = new Request('http://localhost/api/assets', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ kind: secretValue, value: 'example.com' }),
  });
  const bodyRes = await parseBody(
    badBodyReq,
    z.object({ kind: z.enum(['domain', 'ip']), value: z.string() }),
  );
  assert.equal(bodyRes.ok, false);
  if (!bodyRes.ok) {
    assert.equal(bodyRes.response.status, 400);
    const json = (await bodyRes.response.json()) as { field: string; message: string };
    assert.equal(json.field, 'kind');
    assert.equal(typeof json.message, 'string');
    assert.equal(JSON.stringify(json).includes(secretValue), false);
  }

  const badQueryReq = new Request(
    `http://localhost/api/assets?limit=${encodeURIComponent(secretValue)}`,
  );
  const queryRes = parseQuery(
    badQueryReq,
    z.object({ limit: z.coerce.number().int().min(1) }),
  );
  assert.equal(queryRes.ok, false);
  if (!queryRes.ok) {
    assert.equal(queryRes.response.status, 400);
    const json = (await queryRes.response.json()) as { field: string; message: string };
    assert.equal(json.field, 'limit');
    assert.equal(JSON.stringify(json).includes(secretValue), false);
  }

  const paramsRes = await parseParams(
    Promise.resolve({ id: secretValue }),
    z.object({ id: z.string().uuid() }),
  );
  assert.equal(paramsRes.ok, false);
  if (!paramsRes.ok) {
    assert.equal(paramsRes.response.status, 400);
    const json = (await paramsRes.response.json()) as { field: string; message: string };
    assert.equal(json.field, 'id');
    assert.equal(JSON.stringify(json).includes(secretValue), false);
  }
});

test('audit hash chain detects payload tampering', () => {
  const orgId = '00000000-0000-4000-8000-000000000001';
  const actorId = '00000000-0000-4000-8000-000000000002';

  const p1 = { value: 'example.com', kind: 'domain' };
  const h1 = computeAuditHash(
    GENESIS_HASH,
    canonicalJson({ action: 'asset.create', actorId, orgId, payload: p1 }),
  );

  const p2 = { kind: 'ip', value: '198.51.100.1' };
  const h2 = computeAuditHash(
    h1,
    canonicalJson({ action: 'asset.verify', actorId, orgId, payload: p2 }),
  );

  const valid = verifyAuditRecords([
    {
      id: 1n,
      orgId,
      actorId,
      action: 'asset.create',
      payload: { kind: 'domain', value: 'example.com' }, // different key order, same canonical JSON
      prevHash: GENESIS_HASH,
      hash: h1,
    },
    {
      id: 2n,
      orgId,
      actorId,
      action: 'asset.verify',
      payload: p2,
      prevHash: h1,
      hash: h2,
    },
  ]);
  assert.deepEqual(valid, { ok: true, brokenAt: null });

  const tampered = verifyAuditRecords([
    {
      id: 1n,
      orgId,
      actorId,
      action: 'asset.create',
      payload: { kind: 'domain', value: 'tampered.com' },
      prevHash: GENESIS_HASH,
      hash: h1,
    },
    {
      id: 2n,
      orgId,
      actorId,
      action: 'asset.verify',
      payload: p2,
      prevHash: h1,
      hash: h2,
    },
  ]);
  assert.deepEqual(tampered, { ok: false, brokenAt: '1' });
});
