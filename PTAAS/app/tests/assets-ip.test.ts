// Alvo `ip` só pode ser público — achado ALTO do laudo de 02/12/2026.
// O motor roda no host: loopback, RFC1918, link-local e CGNAT seriam SSRF.
// Corre: node --env-file=.env --test tests/assets-ip.test.ts   (a partir de app/)
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { isValidIpAsset } = (await import('../lib/asset-ip.ts')) as typeof import('../lib/asset-ip');

const REJEITADOS = [
  '127.0.0.1', // loopback
  '127.10.20.30', // 127/8
  '::1', // loopback v6
  '10.0.0.1', // RFC1918
  '172.16.0.1', // RFC1918
  '172.31.255.254', // RFC1918 (borda)
  '192.168.1.1', // RFC1918
  '169.254.169.254', // metadata da cloud
  '100.64.0.1', // CGNAT
  'fd00::1', // ULA
  'fe80::1', // link-local v6
  '0.0.0.0', // unspecified
  '::', // unspecified v6
  '198.18.0.1', // benchmarking RFC 2544
  '224.0.0.1', // multicast
  '240.0.0.1', // reserved
  '192.0.0.5', // IETF protocol assignments
  '::ffff:10.0.0.1', // IPv4 mapeado privado
];

const ACEITOS = ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2001:4860:4860::8888', '::ffff:8.8.8.8', 'a.b.c']; // último é inválido

test('rejeita faixas internas e especiais', () => {
  for (const v of REJEITADOS) assert.equal(isValidIpAsset(v), false, `${v} deveria ser rejeitado`);
});

test('aceita IPv4 e IPv6 públicos', () => {
  for (const v of ['8.8.8.8', '1.1.1.1', '93.184.216.34', '2001:4860:4860::8888', '::ffff:8.8.8.8']) {
    assert.equal(isValidIpAsset(v), true, `${v} deveria ser aceito`);
  }
});

test('recusa o que não é IP', () => {
  for (const v of ['a.b.c', 'localhost', '', '999.1.1.1']) assert.equal(isValidIpAsset(v), false, `${v} não é IP`);
});
