import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const { default: config } = (await import('../next.config.ts')) as typeof import('../next.config');

// Pentest 2026-11-30 (L3): o domínio não está na lista de preload; o header não pode prometê-lo.
test('HSTS do app e do proxy: 2 anos + includeSubDomains, sem preload até o domínio entrar na lista', async () => {
  const rules = await config.headers!();
  const hsts = rules.flatMap((r) => r.headers).find((h) => h.key === 'Strict-Transport-Security');
  assert.equal(hsts?.value, 'max-age=63072000; includeSubDomains');

  const caddy = await readFile(new URL('../../deploy/Caddyfile', import.meta.url), 'utf8');
  const line = caddy.split('\n').find((l) => l.includes('Strict-Transport-Security'));
  assert.ok(line, 'Caddyfile sem Strict-Transport-Security');
  assert.match(line, /max-age=63072000; includeSubDomains"/);
  assert.doesNotMatch(line, /preload/);
});
