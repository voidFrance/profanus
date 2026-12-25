/**
 * Middleware/browser surface security tests.
 * A credencial `/p/<token>` do portal não pode ir para o log de segurança, e em
 * produção `PROFANUS_HOSTS` vazio falha fechado (503).
 *
 *   node --test tests/config.security.test.ts
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { NextRequest } = (await import('next/server')) as typeof import('next/server');
const { middleware } = (await import('../middleware.ts')) as typeof import('../middleware');
const { resetEdgeLimits } = (await import('../lib/edge-limit.ts')) as typeof import('../lib/edge-limit');

test('security: middleware security log must not contain the portal token of /p/<token>', async () => {
  resetEdgeLimits();
  const token = 'v1.eyJvIjoiYWFhYSIsImUiOjk5OTk5OTk5OTksImkiOjF9.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const path = `/p/${token}`;
  const ip = '203.0.113.50';

  const lines: string[] = [];
  const original = console.warn;
  console.warn = (msg?: unknown) => {
    lines.push(String(msg));
  };
  let limited = false;
  try {
    // A bot-classified client has a 30/min budget; the 31st hit logs the rate-limit event.
    for (let i = 0; i < 31; i++) {
      const res = await middleware(
        new NextRequest(`https://profanus.com.br${path}`, {
          headers: { 'user-agent': 'curl/8.5.0', 'x-real-ip': ip },
        }),
      );
      if (res.status === 429) {
        limited = true;
        break;
      }
    }
  } finally {
    console.warn = original;
    resetEdgeLimits();
  }

  // Control: the security log path really ran and recorded the rate-limit event.
  assert.equal(limited, true, 'expected middleware to rate-limit the 31st request');
  const rateLines = lines.filter((line) => line.includes('"ev":"rate_limit"'));
  assert.ok(rateLines.length > 0, 'expected a rate_limit security log line');
  assert.equal(
    rateLines.some((line) => line.includes(token)),
    false,
    'security log line leaked the portal token in route',
  );
  assert.ok(
    rateLines.every((line) => line.includes('"/p/[redacted]"')),
    'expected portal route to be redacted to /p/[redacted]',
  );
});

test('security: production middleware rejects requests when PROFANUS_HOSTS is empty', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevHosts = process.env.PROFANUS_HOSTS;
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.PROFANUS_HOSTS;
    const res = await middleware(
      new NextRequest('https://evil.example/api/healthz', {
        headers: { 'user-agent': 'curl/8.5.0', 'x-real-ip': '203.0.113.55' },
      }),
    );
    assert.equal(res.status, 503);
  } finally {
    console.warn = originalWarn;
    if (prevEnv === undefined) delete (process.env as Record<string, string | undefined>).NODE_ENV;
    else (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
    if (prevHosts === undefined) delete process.env.PROFANUS_HOSTS;
    else process.env.PROFANUS_HOSTS = prevHosts;
  }
});
