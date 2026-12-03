import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const { canonicalScope, scopeSha256, ScopeError } = (await import(
  '../lib/scope.ts'
)) as typeof import('../lib/scope');

const vector = JSON.parse(
  readFileSync(new URL('../../engine/tests/vectors/scope-v1.json', import.meta.url), 'utf8'),
) as { input: Record<string, unknown>; canonical: string; sha256: string };

test('canonicalScope_matches_cross_language_vector', () => {
  assert.equal(canonicalScope(vector.input), vector.canonical);
});

test('scopeSha256_matches_cross_language_vector', () => {
  assert.equal(scopeSha256(vector.input), vector.sha256);
});

test('canonicalScope_rejects_non_ascii_and_floats', () => {
  assert.throws(() => canonicalScope({ host: 'exémplo' }), ScopeError);
  assert.throws(() => canonicalScope({ max_rps: 1.5 }), ScopeError);
  assert.throws(() => canonicalScope({ flag: true }), ScopeError);
});
