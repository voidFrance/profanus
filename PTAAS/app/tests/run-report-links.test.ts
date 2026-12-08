import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { runReportLinks } = (await import('../lib/queries/runs.ts')) as typeof import('../lib/queries/runs');
const { verifyPortalToken } = (await import(
  '../lib/portal-token.ts'
)) as typeof import('../lib/portal-token');

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';
const SECRET = 'run-report-links-secret-0123456789abcdef';

test('run done with delivery shows both download and portal link', async () => {
  const links = runReportLinks({
    runId: RUN_ID,
    orgId: ORG_ID,
    state: 'done',
    hasDelivery: true,
    portalSecret: SECRET,
  });
  assert.equal(links.downloadUrl, `/api/runs/${RUN_ID}/report`);
  assert.ok(links.portalPath, 'portalPath must be present when delivery exists');
  assert.match(links.portalPath, /^\/p\/v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\?run=/);

  const token = links.portalPath.slice('/p/'.length).split('?')[0]!;
  const verified = await verifyPortalToken(token, { secret: SECRET });
  assert.equal(verified.ok, true);
  if (verified.ok) {
    assert.equal(verified.orgId, ORG_ID);
  }
});

test('run done without delivery shows download only', () => {
  const links = runReportLinks({
    runId: RUN_ID,
    orgId: ORG_ID,
    state: 'done',
    hasDelivery: false,
    portalSecret: SECRET,
  });
  assert.equal(links.downloadUrl, `/api/runs/${RUN_ID}/report`);
  assert.equal(links.portalPath, null);
});

test('running or pending run shows neither download nor portal link', () => {
  for (const state of ['pending', 'running', 'error'] as const) {
    const links = runReportLinks({
      runId: RUN_ID,
      orgId: ORG_ID,
      state,
      hasDelivery: true,
      portalSecret: SECRET,
    });
    assert.equal(links.downloadUrl, null, `state=${state} must not show download`);
    assert.equal(links.portalPath, null, `state=${state} must not show portal`);
  }
});
