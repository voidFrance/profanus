// Offline: sem banco, sem rede. Cada versão publicada dos Termos (kind='terms' nas
// migrações) precisa resolver para um modelo de carta existente (D7).
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { register } from 'node:module';
import path from 'node:path';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const root = path.resolve(import.meta.dirname, '..');
const { readLetterMap, renderLetterContent, resolveLetterVersion } = await import(
  '../lib/authorization-letter.ts'
);
type Fields = Parameters<typeof renderLetterContent>[0];

/** Linhas ('versão', 'terms', ...) de INSERT INTO terms_versions em db/migrations. */
function publishedTermsVersions(): string[] {
  const dir = path.join(root, 'db', 'migrations');
  const out = new Set<string>();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql'))) {
    const sql = readFileSync(path.join(dir, file), 'utf8');
    for (const block of sql.matchAll(/INSERT INTO terms_versions[\s\S]*?;/gi)) {
      for (const row of block[0].matchAll(/\(\s*'([0-9]{4}-[0-9]{2}-[0-9]{2})'\s*,\s*'terms'/gi)) {
        out.add(row[1] as string);
      }
    }
  }
  return [...out].sort();
}

function fixture(termsVersion: string, letterVersion?: string | null): Fields {
  const from = new Date('2026-12-10T12:00:00Z');
  return {
    authorizationId: '00000000-0000-4000-8000-000000000001',
    org: 'Org Teste',
    target: 'exemplo.com.br',
    termsVersion,
    letterVersion,
    methods: ['http_get', 'tls_probe'],
    maxRps: 5,
    windowFrom: from,
    windowTo: new Date(from.getTime() + 7 * 86_400_000),
    exclusions: ['/admin'],
    notifiedProvider: true,
    acceptedBy: 'responsavel@exemplo.com.br',
    acceptedAt: new Date('2026-12-09T12:00:00Z'),
    acceptedIp: '198.51.100.1',
    acceptedUa: 'teste',
  };
}

test('há versões de Termos publicadas para verificar', () => {
  assert.ok(publishedTermsVersions().length >= 2);
});

test('toda versão kind=terms resolve para uma carta existente', async () => {
  const map = await readLetterMap();
  for (const v of publishedTermsVersions()) {
    assert.ok(map[v], `letter-map.json sem entrada para os Termos ${v}`);
    const file = path.join(root, 'content', 'legal', `letter-${map[v]}.html`);
    assert.ok(existsSync(file), `modelo ausente: ${file}`);
  }
});

test('a carta renderiza com campos de fixture, sem "campo desconhecido"', async () => {
  for (const v of publishedTermsVersions()) {
    const html = await renderLetterContent(fixture(v));
    assert.ok(html.length > 200);
    assert.doesNotMatch(html, /campo desconhecido/i, `Termos ${v}`);
    assert.doesNotMatch(html, /\{\{/, `placeholder sem substituir nos Termos ${v}`);
  }
});

test('letter_version gravada vence o mapa; sem modelo falha alto', async () => {
  assert.equal(await resolveLetterVersion('2026-12-03', '2026-12-02'), '2026-12-02');
  assert.equal(await resolveLetterVersion('2026-12-03', null), '2026-12-02');
  await assert.rejects(resolveLetterVersion('2031-01-01'), /sem modelo/);
  await assert.rejects(renderLetterContent(fixture('2031-01-01')), /sem modelo/);
  await assert.rejects(renderLetterContent(fixture('2026-12-03', '2031-01-01')), /não existe/);
});
