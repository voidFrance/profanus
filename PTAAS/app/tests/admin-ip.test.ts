import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAdminIpAllowed,
  isAdminPath,
  resolveAdminClientIp,
} from '../lib/admin-ip.ts';

function headers(map: Record<string, string>) {
  return new Headers(map);
}

test('isAdminPath identifica /admin e /api/admin/*', () => {
  assert.equal(isAdminPath('/admin'), true);
  assert.equal(isAdminPath('/admin/'), true);
  assert.equal(isAdminPath('/admin/orgs'), true);
  assert.equal(isAdminPath('/ADMIN'), true);
  assert.equal(isAdminPath('//admin'), true);
  assert.equal(isAdminPath('/api/admin'), true);
  assert.equal(isAdminPath('/api/admin/credits'), true);
  assert.equal(isAdminPath('/api/admin/orgs?limit=10'), true);
  assert.equal(isAdminPath('/dashboard'), false);
  assert.equal(isAdminPath('/administrador'), false);
  assert.equal(isAdminPath('/api/runs'), false);
});

test('resolveAdminClientIp: X-Real-IP > CF-Connecting-IP > último XFF', () => {
  assert.equal(
    resolveAdminClientIp(
      headers({
        'x-real-ip': '187.16.186.38',
        'cf-connecting-ip': '198.51.100.1',
      }),
    ),
    '187.16.186.38',
  );
  assert.equal(
    resolveAdminClientIp(
      headers({
        'cf-connecting-ip': '2804:2484:9993:5e00:b9ee:5e9f:5e23:4dfb',
        'x-forwarded-for': '1.2.3.4, 198.51.100.9',
      }),
    ),
    '2804:2484:9993:5e00:b9ee:5e9f:5e23:4dfb',
  );
  assert.equal(
    resolveAdminClientIp(headers({ 'x-forwarded-for': '1.2.3.4, 187.16.186.38' })),
    '187.16.186.38',
  );
  assert.equal(resolveAdminClientIp(headers({ 'cf-connecting-ip': 'invalido' })), 'unknown');
  assert.equal(resolveAdminClientIp(headers({})), 'unknown');
});

test('isAdminIpAllowed: exato IPv4/IPv6, CIDR, mapeado e fail-closed', () => {
  const list = '187.16.186.38,2804:2484:9993:5e00:b9ee:5e9f:5e23:4dfb,100.97.65.14';
  assert.equal(isAdminIpAllowed('187.16.186.38', list), true);
  assert.equal(isAdminIpAllowed('::ffff:187.16.186.38', list), true);
  assert.equal(isAdminIpAllowed('2804:2484:9993:5e00:b9ee:5e9f:5e23:4dfb', list), true);
  assert.equal(isAdminIpAllowed('2804:2484:9993:5e00:B9EE:5E9F:5E23:4DFB', list), true);
  assert.equal(isAdminIpAllowed('100.97.65.14', list), true);
  assert.equal(isAdminIpAllowed('187.16.186.39', list), false);
  assert.equal(isAdminIpAllowed('2804:2484:9993:5e00::1', list), false);
  assert.equal(isAdminIpAllowed('unknown', list), false);
  assert.equal(isAdminIpAllowed('', list), false);

  assert.equal(isAdminIpAllowed('2804:2484:9993:5e00::1234', '2804:2484:9993:5e00::/64'), true);
  assert.equal(isAdminIpAllowed('2804:2484:9993:5e01::1', '2804:2484:9993:5e00::/64'), false);
  assert.equal(isAdminIpAllowed('100.97.65.99', '100.97.65.0/24'), true);
  assert.equal(isAdminIpAllowed('100.97.66.1', '100.97.65.0/24'), false);

  // Vazio desabilita filtro (compatível com dev e testes sem env)
  assert.equal(isAdminIpAllowed('203.0.113.50', ''), true);
  assert.equal(isAdminIpAllowed('203.0.113.50', '   '), true);
});
