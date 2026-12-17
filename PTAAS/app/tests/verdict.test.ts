// Veredito da varredura: a regra e o que a lista de runs mostra ao cliente.
// Sem banco e sem React: e uma funcao pura, entao o teste cobre as bordas.
import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { emptySeverityCounts, verdictOf } = await import('../lib/verdict.ts');

function sev(partial: Partial<{ crit: number; high: number; med: number; low: number }> = {}) {
  return { ...emptySeverityCounts(), ...partial };
}

test('varredura concluida e sem achado e LIMPO', () => {
  assert.equal(verdictOf({ state: 'done', sev: sev(), coverageGaps: 0 }), 'clean');
});

test('critico ou alto marca EXPOSTO', () => {
  assert.equal(verdictOf({ state: 'done', sev: sev({ crit: 1 }), coverageGaps: 0 }), 'exposed');
  assert.equal(verdictOf({ state: 'done', sev: sev({ high: 2 }), coverageGaps: 0 }), 'exposed');
});

test('so medio/baixo e ATENCAO', () => {
  assert.equal(verdictOf({ state: 'done', sev: sev({ med: 1 }), coverageGaps: 0 }), 'attention');
  assert.equal(verdictOf({ state: 'done', sev: sev({ low: 3 }), coverageGaps: 0 }), 'attention');
});

test('run que nao fechou e INCONCLUSO, com ou sem achado', () => {
  for (const state of ['pending', 'running', 'error'] as const) {
    assert.equal(verdictOf({ state, sev: sev(), coverageGaps: 0 }), 'inconclusive');
    assert.equal(verdictOf({ state, sev: sev({ crit: 1 }), coverageGaps: 0 }), 'inconclusive');
  }
});

test('buraco de cobertura pesa mais que zero achado: nao e LIMPO', () => {
  assert.equal(verdictOf({ state: 'done', sev: sev(), coverageGaps: 1 }), 'inconclusive');
  assert.equal(verdictOf({ state: 'done', sev: sev({ low: 1 }), coverageGaps: 2 }), 'inconclusive');
});
