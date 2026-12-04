// Tiers de dispositivo e leitura de tokens para o campo WebGL do herói.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { classifyGpu, classifyTier, hexToRgb } from '../lib/device.ts';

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

test('software_gpu_forces_static_but_slow_frames_keep_motion', () => {
  assert.equal(classifyTier({ ...base, gpu: 'software' }), 'static');
  assert.equal(classifyTier({ ...base, slow: true }), 'reduced');
});

test('integrated_gpu_or_4gb_or_less_downgrades_to_reduced', () => {
  assert.equal(classifyTier({ ...base, gpu: 'integrated' }), 'reduced');
  assert.equal(classifyTier({ ...base, memory: 4 }), 'reduced');
  assert.equal(classifyTier({ ...base, memory: 8 }), 'full');
});

test('renderer_strings_map_to_gpu_class', () => {
  assert.equal(classifyGpu('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'), 'software');
  assert.equal(classifyGpu('llvmpipe (LLVM 17.0.6, 256 bits)'), 'software');
  assert.equal(classifyGpu('ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00005917) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(classifyGpu('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'integrated');
  assert.equal(classifyGpu('ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'capable');
  assert.equal(classifyGpu('ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)'), 'capable');
  assert.equal(classifyGpu('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'capable');
});

test('hex_token_with_whitespace_parses_to_unit_rgb', () => {
  assert.deepEqual(hexToRgb(' #ec2f24 ', [0, 0, 0]), [236 / 255, 47 / 255, 36 / 255]);
});

test('empty_or_non_hex_token_returns_fallback', () => {
  const fb = [0.5, 0.5, 0.5] as const;
  assert.deepEqual(hexToRgb('', fb), [0.5, 0.5, 0.5]);
  assert.deepEqual(hexToRgb('oklch(0.6 0.2 30)', fb), [0.5, 0.5, 0.5]);
});
