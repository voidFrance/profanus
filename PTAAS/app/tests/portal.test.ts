// Semana 1 — token do portal (/p/<token>), relatório selado e redação do token no log.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  issuePortalToken,
  PORTAL_TOKEN_TTL_SEC,
  verifyPortalToken,
  verifyPortalTokenSignature,
} from '../lib/portal-token.ts';
import { FRONT_MATTER_LINES, sealReport, sha256Hex, splitFrontMatter, verifySealedReport } from '../lib/report.ts';
import { redactRoute, secLog } from '../lib/security-log.ts';

const ORG = '2f0e0d0c-0b0a-4909-8807-060504030201';
const SECRET = 'portal-test-secret-0123456789abcdef0123';
const NOW = 1_800_000_000;

/* ----------------------------------------------------------- token */

test('token válido passa e devolve a org', async () => {
  const { token, expiresAt } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW });
  assert.equal(expiresAt.getTime(), (NOW + PORTAL_TOKEN_TTL_SEC) * 1000);
  const res = await verifyPortalToken(token, { secret: SECRET, nowSec: NOW + 60, revokedBefore: async () => null });
  assert.deepEqual(res, { ok: true, orgId: ORG, exp: NOW + PORTAL_TOKEN_TTL_SEC, iat: NOW });
});

test('validade de 30 dias: no último segundo passa, no exp cai como expired', () => {
  const { token } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW });
  assert.equal(PORTAL_TOKEN_TTL_SEC, 30 * 24 * 3600);
  assert.equal(verifyPortalTokenSignature(token, { secret: SECRET, nowSec: NOW + PORTAL_TOKEN_TTL_SEC - 1 }).ok, true);
  assert.deepEqual(verifyPortalTokenSignature(token, { secret: SECRET, nowSec: NOW + PORTAL_TOKEN_TTL_SEC }), {
    ok: false,
    reason: 'expired',
  });
});

test('revogado: token emitido antes de portal_revoked_before cai; emitido depois passa', async () => {
  const { token: old } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW });
  const revokedAt = new Date((NOW + 10) * 1000);
  const revokedBefore = async (orgId: string) => (orgId === ORG ? revokedAt : null);

  assert.deepEqual(await verifyPortalToken(old, { secret: SECRET, nowSec: NOW + 20, revokedBefore }), {
    ok: false,
    reason: 'revoked',
  });

  const { token: fresh } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW + 30 });
  const res = await verifyPortalToken(fresh, { secret: SECRET, nowSec: NOW + 40, revokedBefore });
  assert.equal(res.ok, true);
});

test('assinatura adulterada, payload trocado, outro segredo ou lixo → recusado', () => {
  const { token } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW });
  const [v, payload, sig] = token.split('.') as [string, string, string];

  const flipped = `${v}.${payload}.${sig.slice(0, -1)}${sig.endsWith('A') ? 'B' : 'A'}`;
  assert.equal(verifyPortalTokenSignature(flipped, { secret: SECRET, nowSec: NOW }).ok, false);

  // Payload de outra org com a assinatura original.
  const forged = Buffer.from(
    JSON.stringify({ o: '3f0e0d0c-0b0a-4909-8807-060504030201', e: NOW + 999_999, i: NOW }),
    'utf8',
  ).toString('base64url');
  assert.deepEqual(verifyPortalTokenSignature(`${v}.${forged}.${sig}`, { secret: SECRET, nowSec: NOW }), {
    ok: false,
    reason: 'invalid_signature',
  });

  assert.deepEqual(verifyPortalTokenSignature(token, { secret: 'outro-segredo-0123456789abcdef', nowSec: NOW }), { // gitleaks:allow
    ok: false,
    reason: 'invalid_signature',
  });
  assert.deepEqual(verifyPortalTokenSignature('nao-e-token', { secret: SECRET }), { ok: false, reason: 'malformed' });
  assert.deepEqual(verifyPortalTokenSignature('x'.repeat(4096), { secret: SECRET }), { ok: false, reason: 'malformed' });
});

test('sem segredo configurado o token não verifica nem é emitido', () => {
  const prev = { p: process.env.PROFANUS_PORTAL_SECRET, h: process.env.PROFANUS_HMAC, s: process.env.PROFANUS_HMAC_SECRET };
  delete process.env.PROFANUS_PORTAL_SECRET;
  delete process.env.PROFANUS_HMAC;
  delete process.env.PROFANUS_HMAC_SECRET;
  try {
    assert.deepEqual(verifyPortalTokenSignature('v1.a.b'), { ok: false, reason: 'missing_secret' });
    assert.throws(() => issuePortalToken(ORG));
  } finally {
    if (prev.p !== undefined) process.env.PROFANUS_PORTAL_SECRET = prev.p;
    if (prev.h !== undefined) process.env.PROFANUS_HMAC = prev.h;
    if (prev.s !== undefined) process.env.PROFANUS_HMAC_SECRET = prev.s;
  }
});

/* --------------------------------------------------------- relatório */

const RUN = 'c0000000-0000-4000-8000-000000000001';
const BODY = '# Relatório Profanus — app.example\n\n## Achados\n\n### 1. [ALTA] SQLi em /login\n';

test('sha256 do front-matter bate com o corpo e o run_id vem lá', () => {
  const sealed = sealReport(BODY, { runId: RUN, generatedAt: new Date('2026-11-29T12:00:00Z') });
  const { frontMatter, body } = splitFrontMatter(sealed.markdown);
  assert.ok(frontMatter);
  assert.equal(frontMatter.run_id, RUN);
  assert.equal(frontMatter.sha256, sealed.sha256);
  assert.equal(body, BODY);
  assert.equal(sha256Hex(BODY), sealed.sha256);
  assert.equal(sealed.bytes, Buffer.byteLength(sealed.markdown, 'utf8'));
  assert.deepEqual(verifySealedReport(sealed.markdown), { ok: true, runId: RUN, sha256: sealed.sha256 });
});

test('o comando de verificação do front-matter (tail -n +10) cobre exatamente o corpo', () => {
  const sealed = sealReport(BODY, { runId: RUN, generatedAt: new Date() });
  const lines = sealed.markdown.split('\n');
  assert.equal(lines[FRONT_MATTER_LINES - 1], '---');
  const tail = lines.slice(FRONT_MATTER_LINES).join('\n');
  assert.equal(sha256Hex(tail), sealed.sha256);
});

test('corpo alterado depois de selado → hash_mismatch', () => {
  const sealed = sealReport(BODY, { runId: RUN, generatedAt: new Date() });
  const tampered = sealed.markdown.replace('[ALTA]', '[BAIXA]');
  assert.deepEqual(verifySealedReport(tampered), { ok: false, reason: 'hash_mismatch' });
  assert.deepEqual(verifySealedReport(BODY), { ok: false, reason: 'no_front_matter' });
});

test('front-matter antigo do motor é descartado e re-selado (sem duplo cabeçalho)', () => {
  const engine = `---\nrun_id: outro\nsha256: ${'0'.repeat(64)}\n---\n${BODY}`;
  const sealed = sealReport(engine, { runId: RUN, generatedAt: new Date() });
  assert.equal(sealed.markdown.match(/^---$/gm)?.length, 2);
  assert.deepEqual(verifySealedReport(sealed.markdown), { ok: true, runId: RUN, sha256: sha256Hex(BODY) });
});

/* --------------------------------------------------------------- log */

test('o token do portal nunca aparece no security-log', () => {
  const { token } = issuePortalToken(ORG, { secret: SECRET, nowSec: NOW });
  assert.equal(redactRoute(`/p/${token}`), '/p/[redacted]');
  assert.equal(redactRoute(`/p/${token}/report?run=${RUN}`), '/p/[redacted]/report');
  assert.equal(redactRoute('/api/runs'), '/api/runs');

  const lines: string[] = [];
  const original = console.warn;
  console.warn = (msg?: unknown) => {
    lines.push(String(msg));
  };
  try {
    secLog({ ev: 'rate_limit', ip: '203.0.113.9', route: `/p/${token}/report?run=${RUN}`, status: 429 });
    secLog({ ev: 'bot_deny', route: `/p/${token}`, status: 403, reason: 'ua' });
  } finally {
    console.warn = original;
  }
  assert.equal(lines.length, 2);
  for (const line of lines) {
    assert.ok(!line.includes(token), 'token vazou para o log');
    assert.ok(!line.includes(token.split('.')[2] ?? '#'), 'assinatura do token vazou para o log');
    assert.match(line, /\/p\/\[redacted\]/);
  }
});
