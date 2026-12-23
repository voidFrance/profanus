import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  deriveReconcileUrl,
  reconcilePaymentsOnce,
  signInternalRequest,
} from './reconcile-payments.mjs';

test('deriveReconcileUrl mantém host/porta locais e troca caminho', () => {
  assert.equal(
    deriveReconcileUrl('http://127.0.0.1:3100/api/internal/run-callback'),
    'http://127.0.0.1:3100/api/internal/payments/reconcile',
  );
});

test('signInternalRequest segue contrato HMAC-SHA256 ts.nonce.body', () => {
  const sig = signInternalRequest('segredo', 1700000000, 'reconcile-1234', '{"limit":50}');
  const expected = crypto
    .createHmac('sha256', 'segredo')
    .update('1700000000.reconcile-1234.{"limit":50}', 'utf8')
    .digest('hex');
  assert.equal(sig, expected);
});

test('reconcilePaymentsOnce envia headers HMAC válidos e registra quando há mudanças', async () => {
  const events = [];
  let seenUrl = '';
  let seenHeaders = null;
  let seenBody = '';

  const res = await reconcilePaymentsOnce(
    {
      reconcileUrl: 'http://127.0.0.1:3100/api/internal/payments/reconcile',
      hmacSecret: 'super-secret-hmac-key',
      limit: 25,
      maxAgeHours: 48,
    },
    (level, event, fields) => events.push({ level, event, fields }),
    async (url, init) => {
      seenUrl = String(url);
      seenHeaders = init.headers;
      seenBody = String(init.body);
      return new Response(
        JSON.stringify({
          ok: true,
          checked: 2,
          confirmed: 1,
          alreadyApproved: 0,
          failed: 1,
          stillPending: 0,
          amountMismatches: 0,
          errors: 0,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    },
  );

  assert.equal(res.ok, true);
  assert.equal(seenUrl, 'http://127.0.0.1:3100/api/internal/payments/reconcile');
  assert.equal(seenBody, '{"limit":25,"maxAgeHours":48}');
  assert.ok(seenHeaders['x-prof-ts']);
  assert.match(seenHeaders['x-prof-nonce'], /^reconcile-/);
  assert.equal(
    seenHeaders['x-prof-sig'],
    signInternalRequest(
      'super-secret-hmac-key',
      seenHeaders['x-prof-ts'],
      seenHeaders['x-prof-nonce'],
      seenBody,
    ),
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'payments.reconciled');
  assert.equal(events[0].fields.confirmed, 1);
  assert.equal(events[0].fields.failed, 1);
});

test('reconcilePaymentsOnce trata 503 sem logar erro e absorve falha de rede', async () => {
  const events = [];
  const r503 = await reconcilePaymentsOnce(
    { reconcileUrl: 'http://127.0.0.1:3100/api/internal/payments/reconcile', hmacSecret: 'k' },
    (level, event) => events.push({ level, event }),
    async () => new Response('{"code":"service_unavailable"}', { status: 503 }),
  );
  assert.equal(r503.unconfigured, true);
  assert.equal(events.length, 0);

  const rErr = await reconcilePaymentsOnce(
    { reconcileUrl: 'http://127.0.0.1:3100/api/internal/payments/reconcile', hmacSecret: 'k' },
    (level, event) => events.push({ level, event }),
    async () => {
      throw new Error('ECONNREFUSED');
    },
  );
  assert.equal(rErr.ok, false);
  assert.equal(events.length, 1);
  assert.equal(events[0].event, 'payments.reconcile_error');
});
