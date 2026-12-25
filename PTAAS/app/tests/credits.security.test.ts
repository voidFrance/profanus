// Créditos/pagamentos — testes da máquina de estados do pagamento Pix (webhook AbacatePay).
// A partir de PTAAS/app/:
//   node --env-file=.env --test tests/credits.security.test.ts
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { register } from 'node:module';
import test from 'node:test';
import { sql } from 'drizzle-orm';
import type * as WebhookRoute from '../app/api/webhooks/abacatepay/route.ts';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

// Import dinâmico depois do register(): o loader de aliases precisa de estar ativo antes do módulo.
const { POST: webhookPost } = (await import(
  '../app/api/webhooks/abacatepay/route.ts'
)) as typeof WebhookRoute;

const SECRET = 'whsec_credits_proof';
const PUBLIC_KEY = 'pub_credits_proof';

process.env.ABACATEPAY_WEBHOOK_SECRET = SECRET;
process.env.ABACATEPAY_PUBLIC_KEY = PUBLIC_KEY;

function signedWebhook(
  event: string,
  gatewayPaymentId: string,
  amount: number | null = 9900,
  eventId = `evt_${crypto.randomUUID()}`,
): Request {
  const transparent: Record<string, unknown> = { id: gatewayPaymentId, status: 'PAID' };
  if (amount !== null) transparent.amount = amount;
  const raw = JSON.stringify({
    id: eventId,
    event,
    devMode: false,
    data: { transparent },
  });
  const sig = crypto.createHmac('sha256', PUBLIC_KEY).update(raw, 'utf8').digest('base64');
  return new Request(
    `https://app.profanus.test/api/webhooks/abacatepay?webhookSecret=${SECRET}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': sig },
      body: raw,
    },
  );
}

async function seedPayment(): Promise<{ orgId: string; gatewayPaymentId: string }> {
  const orgId = crypto.randomUUID();
  const gatewayPaymentId = `pix_${crypto.randomUUID()}`;
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ($1::uuid, 'Org Credits Security', $2)`, [
    orgId,
    `credits-security-${orgId}`,
  ]);
  await withTenant(orgId, async (tx) => {
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${orgId}::uuid, 0)`);
    await tx.execute(sql`
      INSERT INTO credit_payments
        (org_id, gateway, gateway_payment_id, package_code, amount_cents, credits_granted, status)
      VALUES (${orgId}::uuid, 'abacatepay', ${gatewayPaymentId}, 'essencial', 9900, 340, 'pending')
    `);
  });
  return { orgId, gatewayPaymentId };
}

async function balanceOf(orgId: string): Promise<number> {
  const res = await withTenant(orgId, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`),
  );
  return (res.rows[0] as { balance: number }).balance;
}

test('control: paid webhook on a pending charge credits the wallet once', async () => {
  const { orgId, gatewayPaymentId } = await seedPayment();
  try {
    const res = await webhookPost(signedWebhook('transparent.completed', gatewayPaymentId));
    assert.equal(res.status, 200);
    const body = (await res.json()) as { outcome?: string };
    assert.equal(body.outcome, 'confirmed');
    assert.equal(await balanceOf(orgId), 340);
  } finally {
    await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [orgId]);
  }
});

test(
  'security: a paid webhook still credits a charge whose expiry was processed first',
  async () => {
    const { orgId, gatewayPaymentId } = await seedPayment();
    try {
      // O evento de expiração chega (ou é processado) antes do pagamento.
      const expired = await webhookPost(signedWebhook('transparent.expired', gatewayPaymentId));
      assert.equal(expired.status, 200);

      // O Pix foi pago: o webhook de pagamento chega com o valor exato.
      const paid = await webhookPost(signedWebhook('transparent.completed', gatewayPaymentId));
      assert.equal(paid.status, 200);

      // O cliente pagou: os créditos do pacote têm de entrar na carteira.
      assert.equal(await balanceOf(orgId), 340);

      // Um pagamento pago após expiração pode ser estornado e refunded permanece terminal.
      const refunded = await webhookPost(signedWebhook('transparent.refunded', gatewayPaymentId));
      assert.equal(refunded.status, 200);
      assert.equal(await balanceOf(orgId), 0);

      const replayAfterRefund = await webhookPost(
        signedWebhook('transparent.completed', gatewayPaymentId),
      );
      assert.equal(replayAfterRefund.status, 200);
      const replayBody = (await replayAfterRefund.json()) as { outcome?: string };
      assert.equal(replayBody.outcome, 'invalid_state');
      assert.equal(await balanceOf(orgId), 0);
    } finally {
      await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [orgId]);
    }
  },
);

test('security: webhook deduplicates eventId and rejects missing amount', async () => {
  const { orgId, gatewayPaymentId } = await seedPayment();
  const prevApiKey = process.env.ABACATEPAY_API_KEY;
  delete process.env.ABACATEPAY_API_KEY;
  const eventId = `evt_${crypto.randomUUID()}`;
  const eventKey = `abacatepay:${crypto.createHash('sha256').update(eventId, 'utf8').digest('hex')}`;
  const missingAmountEventId = `evt_${crypto.randomUUID()}`;
  const missingAmountKey = `abacatepay:${crypto.createHash('sha256').update(missingAmountEventId, 'utf8').digest('hex')}`;
  try {
    const missingAmount = await webhookPost(
      signedWebhook('transparent.completed', gatewayPaymentId, null, missingAmountEventId),
    );
    assert.equal(missingAmount.status, 422);
    assert.equal(await balanceOf(orgId), 0);

    const first = await webhookPost(
      signedWebhook('transparent.completed', gatewayPaymentId, 9900, eventId),
    );
    assert.equal(first.status, 200);
    assert.equal(((await first.json()) as { outcome?: string }).outcome, 'confirmed');
    assert.equal(await balanceOf(orgId), 340);

    const dup = await webhookPost(
      signedWebhook('transparent.completed', gatewayPaymentId, 9900, eventId),
    );
    assert.equal(dup.status, 200);
    assert.equal(((await dup.json()) as { idempotent?: boolean }).idempotent, true);

    const tampered = await webhookPost(
      signedWebhook('transparent.completed', gatewayPaymentId, 100, eventId),
    );
    assert.equal(tampered.status, 409);
  } finally {
    if (prevApiKey === undefined) delete process.env.ABACATEPAY_API_KEY;
    else process.env.ABACATEPAY_API_KEY = prevApiKey;
    await pool.query(`DELETE FROM hmac_nonces WHERE nonce = ANY($1)`, [
      [eventKey, missingAmountKey],
    ]);
    await pool.query(`DELETE FROM orgs WHERE id = $1::uuid`, [orgId]);
  }
});

test.after(async () => {
  await pool.end();
});
