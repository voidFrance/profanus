// Tiers de dispositivo e leitura de tokens para o campo WebGL do herói.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyTier, hexToRgb } from '../lib/device.ts';

const base = { reducedMotion: false, finePointer: true, cores: 8, webgl2: true };

test('full_tier_for_fine_pointer_with_webgl2_and_4plus_cores', () => {
  assert.equal(classifyTier(base), 'full');
});

test('reduced_motion_forces_static_even_with_capable_gpu', () => {
  assert.equal(classifyTier({ ...base, reducedMotion: true }), 'static');
});

test('missing_webgl2_falls_back_to_static', () => {
  assert.equal(classifyTier({ ...base, webgl2: false }), 'static');
});

test('coarse_pointer_downgrades_to_reduced', () => {
  assert.equal(classifyTier({ ...base, finePointer: false }), 'reduced');
});

test('fewer_than_4_cores_downgrades_to_reduced', () => {
  assert.equal(classifyTier({ ...base, cores: 2 }), 'reduced');
});

test('server_snapshot_inputs_never_yield_webgl', () => {
  // Os snapshots de servidor de useDeviceTier: reduced=false, fine=false, cores=0, webgl2=false.
  assert.equal(classifyTier({ reducedMotion: false, finePointer: false, cores: 0, webgl2: false }), 'static');
});

test('hex_token_with_whitespace_parses_to_unit_rgb', () => {
  assert.deepEqual(hexToRgb(' #ec2f24 ', [0, 0, 0]), [236 / 255, 47 / 255, 36 / 255]);
});

test('empty_or_non_hex_token_returns_fallback', () => {
  const fb = [0.5, 0.5, 0.5] as const;
  assert.deepEqual(hexToRgb('', fb), [0.5, 0.5, 0.5]);
  assert.deepEqual(hexToRgb('oklch(0.6 0.2 30)', fb), [0.5, 0.5, 0.5]);
});
