// AbacatePay — testes unitários (cliente HTTP, configuração fail-closed,
// sanitização, verificação HMAC/secret, parser de webhook) + testes de integração
// SQL/domínio de credit_confirm_payment / credit_fail_payment / credit_refund_payment
// quando DATABASE_URL está disponível e migration 0019 foi aplicada.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';
import {
  AbacatePayApiError,
  checkPixCharge,
  createPixCharge,
  isAbacatePayConfigured,
  normalizeCoupon,
  parseAbacateWebhookEvent,
  quotePixCharge,
  sanitizePixDescription,
  verifyAbacateWebhook,
} from '../lib/abacatepay.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { confirmAbacatePayment, refundAbacatePayment } = (await import(
  '../lib/payments.ts'
)) as typeof import('../lib/payments');

const HAS_DB = Boolean(process.env.DATABASE_URL);
const TEST_ORG = '77777777-7777-4777-8777-777777777777';

test.after(async () => {
  await pool.end();
});

function sign(rawBody: string, publicKey: string): string {
  return crypto.createHmac('sha256', publicKey).update(rawBody, 'utf8').digest('base64');
}

test('verifyAbacateWebhook: aceita secret e assinatura HMAC-SHA256 válidos', () => {
  const rawBody = JSON.stringify({ event: 'transparent.completed', data: { id: 'pix_1' } });
  const sig = sign(rawBody, 'pub_key_test');

  const res = verifyAbacateWebhook({
    secretParam: 'whsec_123',
    signatureHeader: sig,
    rawBody,
    env: { webhookSecret: 'whsec_123', publicKey: 'pub_key_test', nodeEnv: 'production' },
  });
  assert.deepEqual(res, { ok: true });
});

test('verifyAbacateWebhook: recusa secret inválido ou ausente', () => {
  const rawBody = '{}';
  const env = { webhookSecret: 'whsec_123', publicKey: 'pub_key_test', nodeEnv: 'production' };

  const wrong = verifyAbacateWebhook({
    secretParam: 'whsec_wrong',
    signatureHeader: sign(rawBody, 'pub_key_test'),
    rawBody,
    env,
  });
  assert.equal(wrong.ok, false);
  if (!wrong.ok) assert.equal(wrong.status, 401);

  const missing = verifyAbacateWebhook({
    secretParam: null,
    signatureHeader: sign(rawBody, 'pub_key_test'),
    rawBody,
    env,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.status, 401);
});

test('verifyAbacateWebhook: recusa assinatura HMAC adulterada ou ausente', () => {
  const rawBody = JSON.stringify({ event: 'transparent.completed' });
  const env = { webhookSecret: 'whsec_123', publicKey: 'pub_key_test', nodeEnv: 'production' };

  const badSig = verifyAbacateWebhook({
    secretParam: 'whsec_123',
    signatureHeader: sign('{"tampered":true}', 'pub_key_test'),
    rawBody,
    env,
  });
  assert.equal(badSig.ok, false);
  if (!badSig.ok) assert.equal(badSig.status, 401);

  const noSig = verifyAbacateWebhook({
    secretParam: 'whsec_123',
    signatureHeader: null,
    rawBody,
    env,
  });
  assert.equal(noSig.ok, false);
  if (!noSig.ok) assert.equal(noSig.status, 401);
});

test('verifyAbacateWebhook: falha fechada (503) se secret ou public key faltarem em produção', () => {
  const resNoSecret = verifyAbacateWebhook({
    secretParam: 'anything',
    signatureHeader: null,
    rawBody: '{}',
    env: { webhookSecret: '', publicKey: 'pub', nodeEnv: 'production' },
  });
  assert.equal(resNoSecret.ok, false);
  if (!resNoSecret.ok) assert.equal(resNoSecret.status, 503);

  const resNoPub = verifyAbacateWebhook({
    secretParam: 'whsec_123',
    signatureHeader: null,
    rawBody: '{}',
    env: { webhookSecret: 'whsec_123', publicKey: '', nodeEnv: 'production' },
  });
  assert.equal(resNoPub.ok, false);
  if (!resNoPub.ok) assert.equal(resNoPub.status, 503);
});

test('isAbacatePayConfigured: fail-closed em produção e permissivo em development', () => {
  assert.equal(
    isAbacatePayConfigured({
      apiKey: 'abc_live_key',
      webhookSecret: 'whsec_live',
      publicKey: 'pub_live',
      nodeEnv: 'production',
    }),
    true,
  );
  assert.equal(
    isAbacatePayConfigured({
      apiKey: '',
      webhookSecret: 'whsec_live',
      publicKey: 'pub_live',
      nodeEnv: 'production',
    }),
    false,
  );
  assert.equal(
    isAbacatePayConfigured({
      apiKey: 'abc_live_key',
      webhookSecret: '',
      publicKey: 'pub_live',
      nodeEnv: 'production',
    }),
    false,
  );
  assert.equal(
    isAbacatePayConfigured({
      apiKey: 'abc_live_key',
      webhookSecret: 'whsec_live',
      publicKey: '',
      nodeEnv: 'production',
    }),
    false,
  );
  assert.equal(
    isAbacatePayConfigured({
      apiKey: 'abc_live_key',
      webhookSecret: '   ',
      publicKey: 'pub_live',
      nodeEnv: 'production',
    }),
    false,
  );

  // Em development, basta apiKey
  assert.equal(
    isAbacatePayConfigured({
      apiKey: 'abc_dev_key',
      webhookSecret: '',
      publicKey: '',
      nodeEnv: 'development',
    }),
    true,
  );
  assert.equal(
    isAbacatePayConfigured({
      apiKey: '',
      webhookSecret: 'whsec_dev',
      publicKey: 'pub_dev',
      nodeEnv: 'development',
    }),
    false,
  );
});

test('sanitizePixDescription: remove $, normaliza travessões, preserva acentos e limita a 140 chars', () => {
  assert.equal(
    sanitizePixDescription('  Profanus — Contínuo  –  R$ 199,00 (900 créditos)!@#  '),
    'Profanus - Contínuo - R 199,00 (900 créditos)',
  );

  const longInput = `Contínuo — créditos $ ${'a'.repeat(200)}`;
  const sanitized = sanitizePixDescription(longInput);
  assert.equal(sanitized.length, 140);
  assert.ok(sanitized.startsWith('Contínuo - créditos '));
  assert.equal(sanitized.includes('$'), false);
});

test('parseAbacateWebhookEvent: interpreta payload v2 transparent.completed com amountCents', () => {
  const raw = JSON.stringify({
    id: 'log_abc',
    event: 'transparent.completed',
    apiVersion: 2,
    devMode: false,
    data: {
      transparent: {
        id: 'pix_char_123',
        status: 'PAID',
        amount: 19900,
      },
    },
  });

  const parsed = parseAbacateWebhookEvent(raw);
  assert.ok(parsed);
  assert.equal(parsed.eventId, 'log_abc');
  assert.equal(parsed.event, 'transparent.completed');
  assert.equal(parsed.gatewayPaymentId, 'pix_char_123');
  assert.equal(parsed.status, 'PAID');
  assert.equal(parsed.amountCents, 19900);
  assert.equal(parsed.devMode, false);
});

test('parseAbacateWebhookEvent: interpreta payload v1 billing.paid com amountCents e rejeita JSON quebrado', () => {
  const raw = JSON.stringify({
    id: 'log_v1',
    event: 'billing.paid',
    devMode: true,
    data: {
      pixQrCode: { id: 'pix_legacy_9', status: 'PAID', amount: 9900 },
    },
  });

  const parsed = parseAbacateWebhookEvent(raw);
  assert.ok(parsed);
  assert.equal(parsed.gatewayPaymentId, 'pix_legacy_9');
  assert.equal(parsed.amountCents, 9900);
  assert.equal(parsed.devMode, true);

  const billingV1 = parseAbacateWebhookEvent(
    JSON.stringify({
      id: 'log_v1_billing',
      event: 'billing.paid',
      devMode: false,
      data: {
        billing: { id: 'bill_42', status: 'PAID', amount: 89900 },
      },
    }),
  );
  assert.ok(billingV1);
  assert.equal(billingV1.gatewayPaymentId, 'bill_42');
  assert.equal(billingV1.amountCents, 89900);

  const badAmount = parseAbacateWebhookEvent(
    JSON.stringify({
      event: 'transparent.completed',
      data: { transparent: { id: 'pix_zero', status: 'PAID', amount: 0 } },
    }),
  );
  assert.ok(badAmount);
  assert.equal(badAmount.amountCents, null);

  assert.equal(parseAbacateWebhookEvent('{not-json'), null);
  assert.equal(parseAbacateWebhookEvent(JSON.stringify({ data: {} })), null);
});

test('createPixCharge e checkPixCharge: serializam e validam resposta da API v2', async () => {
  const prevKey = process.env.ABACATEPAY_API_KEY;
  const prevUrl = process.env.ABACATEPAY_API_URL;
  process.env.ABACATEPAY_API_KEY = 'abc_test_key';
  process.env.ABACATEPAY_API_URL = 'https://api.abacatepay.test';

  try {
    let seenUrl = '';
    let seenAuth = '';
    let seenBody: Record<string, unknown> = {};

    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      seenUrl = String(input);
      const headers = new Headers(init?.headers);
      seenAuth = headers.get('authorization') ?? '';
      if (typeof init?.body === 'string') {
        seenBody = JSON.parse(init.body) as Record<string, unknown>;
      }
      if (seenUrl.includes('/v2/transparents/create')) {
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: {
              id: 'pix_char_999',
              amount: 9900,
              status: 'PENDING',
              brCode: '000201010212...',
              brCodeBase64: 'data:image/png;base64,AAA=',
              expiresAt: '2026-12-08T15:00:00.000Z',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          error: null,
          data: { status: 'PAID', amount: 9900, expiresAt: '2026-12-08T15:00:00.000Z' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const created = await createPixCharge(
      {
        amountCents: 9900,
        description: 'Profanus — Essencial (340 créditos)',
        externalId: 'pay-1',
        metadata: { packageCode: 'essencial' },
      },
      mockFetch,
    );

    assert.equal(seenUrl, 'https://api.abacatepay.test/v2/transparents/create');
    assert.equal(seenAuth, 'Bearer abc_test_key');
    assert.equal(seenBody.method, 'PIX');
    assert.equal(created.id, 'pix_char_999');
    assert.equal(created.brCode, '000201010212...');
    assert.equal((seenBody.data as { coupon?: string }).coupon, undefined);

    const checked = await checkPixCharge('pix_char_999', mockFetch);
    assert.equal(seenUrl, 'https://api.abacatepay.test/v2/transparents/check?id=pix_char_999');
    assert.equal(checked.status, 'PAID');
    assert.equal(checked.amountCents, 9900);

    await assert.rejects(
      () =>
        createPixCharge(
          { amountCents: 9900, description: 'fail', externalId: 'pay-2' },
          (async () => new Response('{"error":"bad"}', { status: 500 })) as typeof fetch,
        ),
      AbacatePayApiError,
    );
  } finally {
    if (prevKey === undefined) delete process.env.ABACATEPAY_API_KEY;
    else process.env.ABACATEPAY_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.ABACATEPAY_API_URL;
    else process.env.ABACATEPAY_API_URL = prevUrl;
  }
});

test('cupom entra na cobrança e a cotação guarda o valor com desconto', async () => {
  assert.equal(normalizeCoupon(' 30profanus '), '30PROFANUS');
  assert.equal(normalizeCoupon(''), null);
  assert.throws(() => normalizeCoupon('tem espaço'), AbacatePayApiError);

  const prevKey = process.env.ABACATEPAY_API_KEY;
  const prevUrl = process.env.ABACATEPAY_API_URL;
  process.env.ABACATEPAY_API_KEY = 'abc_test_key';
  process.env.ABACATEPAY_API_URL = 'https://api.abacatepay.test';
  try {
    let createBody: Record<string, unknown> = {};
    const mockFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/quote')) {
        return new Response(
          JSON.stringify({
            data: { amount: 5000, coupon: '30PROFANUS', discount: 1750, amountAfterDiscount: 3250 },
          }),
          { status: 200 },
        );
      }
      if (typeof init?.body === 'string') createBody = JSON.parse(init.body) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          data: {
            id: 'pix_char_cupom',
            amount: 5000,
            status: 'PENDING',
            brCode: '000201',
            brCodeBase64: 'data:image/png;base64,AAA=',
            expiresAt: null,
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    assert.equal(await quotePixCharge(5000, '30PROFANUS', mockFetch), 3250);
    await createPixCharge(
      { amountCents: 5000, description: 'pacote', externalId: 'pay-c', coupon: '30PROFANUS' },
      mockFetch,
    );
    assert.equal((createBody.data as { coupon?: string }).coupon, '30PROFANUS');

    await assert.rejects(
      () =>
        quotePixCharge(
          5000,
          'NAOEXISTE',
          (async () =>
            new Response(JSON.stringify({ error: 'Could not find coupon NAOEXISTE' }), {
              status: 404,
            })) as typeof fetch,
        ),
      (err: unknown) => err instanceof AbacatePayApiError && err.message === 'Cupom não encontrado.' && err.status === 400,
    );
  } finally {
    if (prevKey === undefined) delete process.env.ABACATEPAY_API_KEY;
    else process.env.ABACATEPAY_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.ABACATEPAY_API_URL;
    else process.env.ABACATEPAY_API_URL = prevUrl;
  }
});

test('quotePixCharge: valida limites (< 100 -> 400, > amountCents -> 502) e cupom genérico SHIPORDIE', async () => {
  const prevKey = process.env.ABACATEPAY_API_KEY;
  const prevUrl = process.env.ABACATEPAY_API_URL;
  process.env.ABACATEPAY_API_KEY = 'abc_test_key';
  process.env.ABACATEPAY_API_URL = 'https://api.abacatepay.test';
  try {
    // Menor que R$ 1,00 em HTTP 200 -> 400
    await assert.rejects(
      () =>
        quotePixCharge(
          5000,
          'MUITODESCONTO',
          (async () =>
            new Response(JSON.stringify({ data: { amountAfterDiscount: 50 } }), {
              status: 200,
            })) as typeof fetch,
        ),
      (err: unknown) =>
        err instanceof AbacatePayApiError &&
        err.status === 400 &&
        err.message === 'Esse cupom não pode ser usado neste valor.',
    );

    // Zero em HTTP 200 -> 400
    await assert.rejects(
      () =>
        quotePixCharge(
          5000,
          'FREE100',
          (async () =>
            new Response(JSON.stringify({ data: { amountAfterDiscount: 0 } }), {
              status: 200,
            })) as typeof fetch,
        ),
      (err: unknown) =>
        err instanceof AbacatePayApiError &&
        err.status === 400 &&
        err.message === 'Esse cupom não pode ser usado neste valor.',
    );

    // Overcharge (> amountCents) -> 502
    await assert.rejects(
      () =>
        quotePixCharge(
          5000,
          'OVERCHARGE',
          (async () =>
            new Response(JSON.stringify({ data: { amountAfterDiscount: 5500 } }), {
              status: 200,
            })) as typeof fetch,
        ),
      (err: unknown) =>
        err instanceof AbacatePayApiError &&
        err.status === 502 &&
        err.message === 'Valor com desconto inválido retornado pelo gateway.',
    );

    // Ausente / não-inteiro -> 502
    await assert.rejects(
      () =>
        quotePixCharge(
          5000,
          'INVALIDO',
          (async () =>
            new Response(JSON.stringify({ data: { amountAfterDiscount: 1234.5 } }), {
              status: 200,
            })) as typeof fetch,
        ),
      (err: unknown) => err instanceof AbacatePayApiError && err.status === 502,
    );

    // Cupom genérico SHIPORDIE (25% off em R$ 199,00 = R$ 149,25)
    let seenUrl = '';
    const after = await quotePixCharge(
      19900,
      'SHIPORDIE',
      (async (input: string | URL | Request) => {
        seenUrl = String(input);
        return new Response(
          JSON.stringify({
            data: { amount: 19900, coupon: 'SHIPORDIE', discount: 4975, amountAfterDiscount: 14925 },
          }),
          { status: 200 },
        );
      }) as typeof fetch,
    );
    assert.equal(after, 14925);
    assert.equal(
      seenUrl,
      'https://api.abacatepay.test/v2/transparents/quote?amount=19900&coupon=SHIPORDIE',
    );
  } finally {
    if (prevKey === undefined) delete process.env.ABACATEPAY_API_KEY;
    else process.env.ABACATEPAY_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.ABACATEPAY_API_URL;
    else process.env.ABACATEPAY_API_URL = prevUrl;
  }
});

test(
  'SQL credit_confirm_payment: credita carteira e é idempotente em reentrega',
  { skip: !HAS_DB },
  async (t) => {
    const fnExists = await pool.query(
      `SELECT 1 FROM pg_proc WHERE proname = 'credit_confirm_payment'`,
    );
    if (fnExists.rows.length === 0) {
      t.skip('migration 0019_abacatepay.sql ainda não aplicada nesta base');
      return;
    }

    await pool.query(`DELETE FROM orgs WHERE slug = 'org-abacate-test'`);
    await pool.query(
      `INSERT INTO orgs (id, name, slug) VALUES ($1::uuid, 'Org Abacate', 'org-abacate-test')`,
      [TEST_ORG],
    );

    const gatewayPaymentId = `pix_test_${Date.now()}`;
    await withTenant(TEST_ORG, async (tx) => {
      await tx.execute(sql`
        INSERT INTO credit_wallets (org_id, balance) VALUES (${TEST_ORG}::uuid, 0)
        ON CONFLICT (org_id) DO UPDATE SET balance = 0
      `);
      await tx.execute(sql`
        INSERT INTO credit_payments (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
        VALUES (${TEST_ORG}::uuid, 'abacatepay', ${gatewayPaymentId}, 'essencial', 9900, 340, 'pending')
      `);
    });

    // Chamada sem p_expected_amount_cents (NULL) deve falhar fechado
    const missingAmount = await pool.query<{ result: Record<string, unknown> }>(
      `SELECT credit_confirm_payment('abacatepay', $1, '{"webhook":true}'::jsonb) AS result`,
      [gatewayPaymentId],
    );
    assert.equal(missingAmount.rows[0]?.result.outcome, 'amount_mismatch');
    assert.equal(missingAmount.rows[0]?.result.expectedAmountCents, 9900);
    assert.equal(missingAmount.rows[0]?.result.receivedAmountCents, null);

    const first = await pool.query<{ result: Record<string, unknown> }>(
      `SELECT credit_confirm_payment('abacatepay', $1, '{"webhook":true}'::jsonb, 9900) AS result`,
      [gatewayPaymentId],
    );
    assert.equal(first.rows[0]?.result.outcome, 'confirmed');
    assert.equal(first.rows[0]?.result.balance, 340);

    // Reentrega do mesmo webhook não duplica créditos
    const second = await pool.query<{ result: Record<string, unknown> }>(
      `SELECT credit_confirm_payment('abacatepay', $1, '{"webhook":true}'::jsonb, 9900) AS result`,
      [gatewayPaymentId],
    );
    assert.equal(second.rows[0]?.result.outcome, 'already_approved');
    assert.equal(second.rows[0]?.result.balance, 340);

    const notFound = await pool.query<{ result: Record<string, unknown> }>(
      `SELECT credit_confirm_payment('abacatepay', 'pix_inexistente', '{}'::jsonb, 9900) AS result`,
    );
    assert.equal(notFound.rows[0]?.result.outcome, 'not_found');

    await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [TEST_ORG]);
  },
);

test(
  'SQL credit_confirm_payment: aceita confirmação tardia a partir de failed',
  { skip: !HAS_DB },
  async (t) => {
    const fnExists = await pool.query(
      `SELECT to_regprocedure('public.credit_confirm_payment(text,text,jsonb,integer)') IS NOT NULL AS ok`,
    );
    if (!fnExists.rows[0]?.ok) {
      t.skip('migration 0030_checkout_hardening.sql ainda não aplicada nesta base');
      return;
    }

    await pool.query(`DELETE FROM orgs WHERE slug = 'org-abacate-test'`);
    await pool.query(
      `INSERT INTO orgs (id, name, slug) VALUES ($1::uuid, 'Org Abacate', 'org-abacate-test')`,
      [TEST_ORG],
    );

    try {
      const gatewayPaymentId = `pix_late_${Date.now()}`;
      await withTenant(TEST_ORG, async (tx) => {
        await tx.execute(sql`
          INSERT INTO credit_wallets (org_id, balance) VALUES (${TEST_ORG}::uuid, 0)
          ON CONFLICT (org_id) DO UPDATE SET balance = 0
        `);
        await tx.execute(sql`
          INSERT INTO credit_payments (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
          VALUES (${TEST_ORG}::uuid, 'abacatepay', ${gatewayPaymentId}, 'essencial', 9900, 340, 'failed')
        `);
      });

      const mismatch = await confirmAbacatePayment(gatewayPaymentId, { webhook: 'late_bad' }, 100);
      assert.equal(mismatch.outcome, 'amount_mismatch');

      const confirmed = await confirmAbacatePayment(gatewayPaymentId, { webhook: 'late_paid' }, 9900);
      assert.equal(confirmed.outcome, 'confirmed');
      assert.equal(confirmed.creditsGranted, 340);
      assert.equal(confirmed.balance, 340);

      await withTenant(TEST_ORG, async (tx) => {
        const p = await tx.execute(
          sql`SELECT status FROM credit_payments WHERE gateway_payment_id = ${gatewayPaymentId}`,
        );
        assert.equal((p.rows[0] as { status: string }).status, 'approved');

        const w = await tx.execute(
          sql`SELECT balance FROM credit_wallets WHERE org_id = ${TEST_ORG}::uuid`,
        );
        assert.equal(Number((w.rows[0] as { balance: number }).balance), 340);
      });
    } finally {
      await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [TEST_ORG]);
    }
  },
);

test(
  'SQL credit_confirm_payment + confirmAbacatePayment: rejeita amount_mismatch e confirma valor exato',
  { skip: !HAS_DB },
  async (t) => {
    const fnExists = await pool.query(
      `SELECT to_regprocedure('public.credit_confirm_payment(text,text,jsonb,integer)') IS NOT NULL AS ok`,
    );
    if (!fnExists.rows[0]?.ok) {
      t.skip('migration 0019_abacatepay.sql (4 args) ainda não aplicada nesta base');
      return;
    }

    await pool.query(`DELETE FROM orgs WHERE slug = 'org-abacate-test'`);
    await pool.query(
      `INSERT INTO orgs (id, name, slug) VALUES ($1::uuid, 'Org Abacate', 'org-abacate-test')`,
      [TEST_ORG],
    );

    try {
      const gatewayPaymentId = `pix_amt_${Date.now()}`;
      await withTenant(TEST_ORG, async (tx) => {
        await tx.execute(sql`
          INSERT INTO credit_wallets (org_id, balance) VALUES (${TEST_ORG}::uuid, 0)
          ON CONFLICT (org_id) DO UPDATE SET balance = 0
        `);
        await tx.execute(sql`
          INSERT INTO credit_payments (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
          VALUES (${TEST_ORG}::uuid, 'abacatepay', ${gatewayPaymentId}, 'essencial', 9900, 340, 'pending')
        `);
      });

      const mismatch = await confirmAbacatePayment(gatewayPaymentId, { webhook: 'tampered' }, 100);
      assert.equal(mismatch.outcome, 'amount_mismatch');
      assert.equal(mismatch.expectedAmountCents, 9900);
      assert.equal(mismatch.receivedAmountCents, 100);

      // Carteira permanece em 0 e pagamento continua pending; auditoria registra mismatch
      await withTenant(TEST_ORG, async (tx) => {
        const w = await tx.execute(
          sql`SELECT balance FROM credit_wallets WHERE org_id = ${TEST_ORG}::uuid`,
        );
        assert.equal(Number((w.rows[0] as { balance: number }).balance), 0);

        const p = await tx.execute(
          sql`SELECT status FROM credit_payments WHERE gateway_payment_id = ${gatewayPaymentId}`,
        );
        assert.equal((p.rows[0] as { status: string }).status, 'pending');

        const a = await tx.execute(
          sql`SELECT action, payload FROM audit_log WHERE org_id = ${TEST_ORG}::uuid AND action = 'credit.purchase_amount_mismatch'`,
        );
        assert.equal(a.rows.length, 1);
      });

      // Valor exato confirma e credita 340 créditos
      const confirmed = await confirmAbacatePayment(gatewayPaymentId, { webhook: 'ok' }, 9900);
      assert.equal(confirmed.outcome, 'confirmed');
      assert.equal(confirmed.creditsGranted, 340);
      assert.equal(confirmed.balance, 340);

      await withTenant(TEST_ORG, async (tx) => {
        const w = await tx.execute(
          sql`SELECT balance FROM credit_wallets WHERE org_id = ${TEST_ORG}::uuid`,
        );
        assert.equal(Number((w.rows[0] as { balance: number }).balance), 340);

        const p = await tx.execute(
          sql`SELECT status FROM credit_payments WHERE gateway_payment_id = ${gatewayPaymentId}`,
        );
        assert.equal((p.rows[0] as { status: string }).status, 'approved');
      });
    } finally {
      await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [TEST_ORG]);
    }
  },
);

test(
  'SQL credit_refund_payment + refundAbacatePayment: estorno total, parcial (sem saldo negativo) e replay idempotente',
  { skip: !HAS_DB },
  async (t) => {
    const fnExists = await pool.query(
      `SELECT to_regprocedure('public.credit_refund_payment(text,text,jsonb)') IS NOT NULL AS ok`,
    );
    if (!fnExists.rows[0]?.ok) {
      t.skip('migration 0019_abacatepay.sql (credit_refund_payment) ainda não aplicada nesta base');
      return;
    }

    await pool.query(`DELETE FROM orgs WHERE slug = 'org-abacate-test'`);
    await pool.query(
      `INSERT INTO orgs (id, name, slug) VALUES ($1::uuid, 'Org Abacate', 'org-abacate-test')`,
      [TEST_ORG],
    );

    try {
      // 1. Estorno total quando a carteira ainda tem o saldo integral (340 -> 0)
      const fullPayId = `pix_refund_full_${Date.now()}`;
      await withTenant(TEST_ORG, async (tx) => {
        await tx.execute(sql`
          INSERT INTO credit_wallets (org_id, balance) VALUES (${TEST_ORG}::uuid, 0)
          ON CONFLICT (org_id) DO UPDATE SET balance = 0
        `);
        await tx.execute(sql`
          INSERT INTO credit_payments (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
          VALUES (${TEST_ORG}::uuid, 'abacatepay', ${fullPayId}, 'essencial', 9900, 340, 'pending')
        `);
      });

      const confirmedFull = await confirmAbacatePayment(fullPayId, { webhook: 'paid' }, 9900);
      assert.equal(confirmedFull.outcome, 'confirmed');
      assert.equal(confirmedFull.balance, 340);

      const fullRefund = await refundAbacatePayment(fullPayId, { webhook: 'refunded' });
      assert.equal(fullRefund.outcome, 'refunded');
      assert.equal(fullRefund.creditsGranted, 340);
      assert.equal(fullRefund.debitedCredits, 340);
      assert.equal(fullRefund.unrecoveredCredits, 0);
      assert.equal(fullRefund.balance, 0);

      await withTenant(TEST_ORG, async (tx) => {
        const w = await tx.execute(
          sql`SELECT balance FROM credit_wallets WHERE org_id = ${TEST_ORG}::uuid`,
        );
        assert.equal(Number((w.rows[0] as { balance: number }).balance), 0);

        const p = await tx.execute(
          sql`SELECT status FROM credit_payments WHERE gateway_payment_id = ${fullPayId}`,
        );
        assert.equal((p.rows[0] as { status: string }).status, 'refunded');

        const ledger = await tx.execute(
          sql`SELECT kind, delta, balance_after FROM credit_transactions
              WHERE org_id = ${TEST_ORG}::uuid AND reference = ${fullPayId} AND kind = 'refund'`,
        );
        assert.equal(ledger.rows.length, 1);
        assert.equal(Number((ledger.rows[0] as { delta: number }).delta), -340);
        assert.equal(Number((ledger.rows[0] as { balance_after: number }).balance_after), 0);

        const auditRows = await tx.execute(
          sql`SELECT action, payload FROM audit_log
              WHERE org_id = ${TEST_ORG}::uuid AND action = 'credit.purchase_refunded'`,
        );
        assert.equal(auditRows.rows.length, 1);
        const payload = auditRows.rows[0]!.payload as Record<string, unknown>;
        assert.equal(payload.gatewayPaymentId, fullPayId);
        assert.equal(payload.debitedCredits, 340);
        assert.equal(payload.unrecoveredCredits, 0);
      });

      // Replay idempotente do estorno total não debita novamente nem duplica ledger/audit
      const fullReplay = await refundAbacatePayment(fullPayId, { webhook: 'refunded_again' });
      assert.equal(fullReplay.outcome, 'already_refunded');
      assert.equal(fullReplay.balance, 0);

      // 2. Estorno parcial quando parte dos créditos já foi consumida (saldo 100 de 340 -> 0, nunca negativo)
      const partialPayId = `pix_refund_partial_${Date.now()}`;
      await withTenant(TEST_ORG, async (tx) => {
        await tx.execute(sql`
          INSERT INTO credit_payments (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
          VALUES (${TEST_ORG}::uuid, 'abacatepay', ${partialPayId}, 'essencial', 9900, 340, 'pending')
        `);
      });

      const confirmedPartial = await confirmAbacatePayment(partialPayId, { webhook: 'paid' }, 9900);
      assert.equal(confirmedPartial.outcome, 'confirmed');
      assert.equal(confirmedPartial.balance, 340);

      // Simula consumo de 240 créditos (restam 100 na carteira)
      await withTenant(TEST_ORG, async (tx) => {
        await tx.execute(
          sql`UPDATE credit_wallets SET balance = 100 WHERE org_id = ${TEST_ORG}::uuid`,
        );
      });

      const partialRefund = await refundAbacatePayment(partialPayId, { webhook: 'refunded' });
      assert.equal(partialRefund.outcome, 'refunded');
      assert.equal(partialRefund.creditsGranted, 340);
      assert.equal(partialRefund.debitedCredits, 100);
      assert.equal(partialRefund.unrecoveredCredits, 240);
      assert.equal(partialRefund.balance, 0);

      await withTenant(TEST_ORG, async (tx) => {
        const w = await tx.execute(
          sql`SELECT balance FROM credit_wallets WHERE org_id = ${TEST_ORG}::uuid`,
        );
        assert.equal(Number((w.rows[0] as { balance: number }).balance), 0);

        const ledger = await tx.execute(
          sql`SELECT kind, delta, balance_after FROM credit_transactions
              WHERE org_id = ${TEST_ORG}::uuid AND reference = ${partialPayId} AND kind = 'refund'`,
        );
        assert.equal(ledger.rows.length, 1);
        assert.equal(Number((ledger.rows[0] as { delta: number }).delta), -100);
        assert.equal(Number((ledger.rows[0] as { balance_after: number }).balance_after), 0);
      });

      // Replay idempotente do estorno parcial
      const partialReplay = await refundAbacatePayment(partialPayId, { webhook: 'refunded_2' });
      assert.equal(partialReplay.outcome, 'already_refunded');
      assert.equal(partialReplay.balance, 0);

      await withTenant(TEST_ORG, async (tx) => {
        const ledger = await tx.execute(
          sql`SELECT count(*)::int AS n FROM credit_transactions
              WHERE org_id = ${TEST_ORG}::uuid AND reference = ${partialPayId} AND kind = 'refund'`,
        );
        assert.equal(Number((ledger.rows[0] as { n: number }).n), 1);

        const auditRows = await tx.execute(
          sql`SELECT count(*)::int AS n FROM audit_log
              WHERE org_id = ${TEST_ORG}::uuid AND action = 'credit.purchase_refunded'`,
        );
        assert.equal(Number((auditRows.rows[0] as { n: number }).n), 2);
      });

      // credit_fail_payment recusa status 'refunded'
      await assert.rejects(
        () =>
          pool.query(
            `SELECT credit_fail_payment('abacatepay', $1, 'refunded', '{}'::jsonb)`,
            [partialPayId],
          ),
        /status inválido/,
      );
    } finally {
      await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [TEST_ORG]);
    }
  },
);

test('checkPixCharge: busca /v2/transparents/get quando /check vem PAID sem amount', async () => {
  const prevKey = process.env.ABACATEPAY_API_KEY;
  const prevUrl = process.env.ABACATEPAY_API_URL;
  process.env.ABACATEPAY_API_KEY = 'abc_test_key';
  process.env.ABACATEPAY_API_URL = 'https://api.abacatepay.test';

  try {
    const calledUrls: string[] = [];
    const mockFetch = (async (input: string | URL | Request) => {
      const url = String(input);
      calledUrls.push(url);
      if (url.includes('/v2/transparents/check')) {
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: { id: 'pix_no_amount', status: 'PAID', expiresAt: '2026-12-25T23:28:46.147Z' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/v2/transparents/get')) {
        return new Response(
          JSON.stringify({
            success: true,
            error: null,
            data: { id: 'pix_no_amount', status: 'PAID', amount: 3250 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as typeof fetch;

    const result = await checkPixCharge('pix_no_amount', mockFetch);
    assert.equal(result.status, 'PAID');
    assert.equal(result.amountCents, 3250);
    assert.equal(calledUrls.length, 2);
    assert.match(calledUrls[0] ?? '', /\/v2\/transparents\/check\?id=pix_no_amount$/);
    assert.match(calledUrls[1] ?? '', /\/v2\/transparents\/get\?id=pix_no_amount$/);
  } finally {
    if (prevKey === undefined) delete process.env.ABACATEPAY_API_KEY;
    else process.env.ABACATEPAY_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.ABACATEPAY_API_URL;
    else process.env.ABACATEPAY_API_URL = prevUrl;
  }
});
