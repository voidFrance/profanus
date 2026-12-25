/**
 * Camada de domínio para compras de créditos via Pix (AbacatePay).
 *
 * - Criação do checkout: valida o pacote no banco (withTenant), gera o Pix
 *   transparente na AbacatePay fora da transação de BD e grava o pagamento
 *   pendente + audit_log.
 * - Confirmação: sempre via função SQL `credit_confirm_payment` (SECURITY DEFINER,
 *   migration 0019), garantindo atomicidade e idempotência tanto no webhook
 *   quanto no polling de status.
 */
import crypto from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';
import { creditPackages, creditPayments } from '../db/schema.ts';
import {
  ABACATEPAY_GATEWAY,
  AbacatePayNotConfiguredError,
  checkPixCharge,
  createPixCharge,
  isAbacatePayConfigured,
} from './abacatepay.ts';
import { append } from './audit.ts';

export const CUSTOM_CREDIT_UNIT_CENTS = 100;
export const CUSTOM_CREDIT_MIN = 10;
export const CUSTOM_CREDIT_MAX = 10_000;

export class InvalidCustomCreditsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidCustomCreditsError';
  }
}

export class PackageNotFoundError extends Error {
  constructor(code: string) {
    super(`Pacote indisponível: ${code}`);
    this.name = 'PackageNotFoundError';
  }
}

export class PaymentNotFoundError extends Error {
  constructor() {
    super('Pagamento não encontrado');
    this.name = 'PaymentNotFoundError';
  }
}

export interface PixCheckoutResult {
  paymentId: string;
  gatewayPaymentId: string;
  packageCode: string;
  packageName: string;
  amountCents: number;
  creditsGranted: number;
  brCode: string;
  brCodeBase64: string;
  expiresAt: string | null;
  status: 'pending';
}

export interface ConfirmPaymentResult {
  outcome: 'confirmed' | 'already_approved' | 'not_found' | 'invalid_state' | 'amount_mismatch';
  paymentId?: string;
  orgId?: string;
  creditsGranted?: number;
  balance?: number;
  currentStatus?: string;
  expectedAmountCents?: number;
  receivedAmountCents?: number;
}

export interface RefundPaymentResult {
  outcome: 'refunded' | 'already_refunded' | 'not_found' | 'invalid_state';
  paymentId?: string;
  orgId?: string;
  creditsGranted?: number;
  debitedCredits?: number;
  unrecoveredCredits?: number;
  balance?: number;
  currentStatus?: string;
}

export interface FailPaymentResult {
  outcome: 'updated' | 'noop' | 'not_found';
  paymentId?: string;
  orgId?: string;
  status?: string;
  currentStatus?: string;
}

export interface PixPaymentStatusResult {
  paymentId: string;
  gatewayPaymentId: string;
  packageCode: string | null;
  amountCents: number;
  creditsGranted: number;
  status: string;
  confirmedAt: string | null;
  balance: number;
}

/**
 * Cria uma cobrança Pix transparente na AbacatePay para o pacote escolhido e
 * persiste o registro pendente em `credit_payments`.
 */
export async function createPixCheckout(
  orgId: string,
  actorUserId: string | null,
  packageCode: string,
): Promise<PixCheckoutResult> {
  if (!isAbacatePayConfigured()) {
    throw new AbacatePayNotConfiguredError();
  }

  const pkg = await withTenant(orgId, async (tx) => {
    const rows = await tx
      .select({
        code: creditPackages.code,
        name: creditPackages.name,
        priceCents: creditPackages.priceCents,
        credits: creditPackages.credits,
        bonusCredits: creditPackages.bonusCredits,
      })
      .from(creditPackages)
      .where(and(eq(creditPackages.code, packageCode), eq(creditPackages.active, true)))
      .limit(1);
    return rows[0] ?? null;
  });

  if (!pkg) {
    throw new PackageNotFoundError(packageCode);
  }

  const creditsGranted = pkg.credits + pkg.bonusCredits;
  const paymentId = crypto.randomUUID();

  const charge = await createPixCharge({
    amountCents: pkg.priceCents,
    description: `Profanus - ${pkg.name} (${creditsGranted} creditos)`,
    expiresInSeconds: 1800,
    externalId: paymentId,
    metadata: {
      paymentId,
      orgId,
      packageCode: pkg.code,
    },
  });

  await withTenant(orgId, async (tx) => {
    await tx.insert(creditPayments).values({
      id: paymentId,
      orgId,
      gateway: ABACATEPAY_GATEWAY,
      gatewayPaymentId: charge.id,
      packageCode: pkg.code,
      amountCents: pkg.priceCents,
      creditsGranted,
      status: 'pending',
      raw: charge.raw,
    });

    await append(
      {
        orgId,
        actorId: actorUserId,
        action: 'credit.checkout_created',
        payload: {
          paymentId,
          gateway: ABACATEPAY_GATEWAY,
          gatewayPaymentId: charge.id,
          packageCode: pkg.code,
          amountCents: pkg.priceCents,
          creditsGranted,
        },
      },
      tx,
    );
  });

  return {
    paymentId,
    gatewayPaymentId: charge.id,
    packageCode: pkg.code,
    packageName: pkg.name,
    amountCents: pkg.priceCents,
    creditsGranted,
    brCode: charge.brCode,
    brCodeBase64: charge.brCodeBase64,
    expiresAt: charge.expiresAt,
    status: 'pending',
  };
}

/**
 * Cria uma cobrança Pix transparente avulsa para quantidade personalizada de
 * créditos (taxa base de 1 crédito = R$ 1,00, conforme 0004_credits.sql).
 */
export async function createCustomPixCheckout(
  orgId: string,
  actorUserId: string | null,
  rawCredits: number,
): Promise<PixCheckoutResult> {
  if (!isAbacatePayConfigured()) {
    throw new AbacatePayNotConfiguredError();
  }

  if (
    !Number.isInteger(rawCredits) ||
    rawCredits < CUSTOM_CREDIT_MIN ||
    rawCredits > CUSTOM_CREDIT_MAX
  ) {
    throw new InvalidCustomCreditsError(
      `Informe entre ${CUSTOM_CREDIT_MIN} e ${CUSTOM_CREDIT_MAX} créditos inteiros`,
    );
  }

  const creditsGranted = rawCredits;
  const amountCents = creditsGranted * CUSTOM_CREDIT_UNIT_CENTS;
  const paymentId = crypto.randomUUID();
  const packageName = `${creditsGranted.toLocaleString('pt-BR')} créditos avulsos`;

  const charge = await createPixCharge({
    amountCents,
    description: `Profanus - Recarga avulsa (${creditsGranted} creditos)`,
    expiresInSeconds: 1800,
    externalId: paymentId,
    metadata: {
      paymentId,
      orgId,
      kind: 'custom',
      customCredits: String(creditsGranted),
    },
  });

  await withTenant(orgId, async (tx) => {
    await tx.insert(creditPayments).values({
      id: paymentId,
      orgId,
      gateway: ABACATEPAY_GATEWAY,
      gatewayPaymentId: charge.id,
      packageCode: null,
      amountCents,
      creditsGranted,
      status: 'pending',
      raw: charge.raw,
    });

    await append(
      {
        orgId,
        actorId: actorUserId,
        action: 'credit.checkout_created',
        payload: {
          paymentId,
          gateway: ABACATEPAY_GATEWAY,
          gatewayPaymentId: charge.id,
          packageCode: null,
          kind: 'custom',
          amountCents,
          creditsGranted,
        },
      },
      tx,
    );
  });

  return {
    paymentId,
    gatewayPaymentId: charge.id,
    packageCode: 'custom',
    packageName,
    amountCents,
    creditsGranted,
    brCode: charge.brCode,
    brCodeBase64: charge.brCodeBase64,
    expiresAt: charge.expiresAt,
    status: 'pending',
  };
}

export type WebhookEventClaim =
  | { status: 'fresh'; key: string }
  | { status: 'duplicate'; recordedStatus: number | null }
  | { status: 'conflict' }
  | { status: 'in_progress' };

const WEBHOOK_EVENT_ROUTE = 'webhook-abacatepay';
const WEBHOOK_STALE_SEC = 60;

function webhookEventKey(eventId: string): string {
  return `abacatepay:${crypto.createHash('sha256').update(eventId, 'utf8').digest('hex')}`;
}

/**
 * Deduplica entregas do webhook AbacatePay por `eventId` reaproveitando `hmac_nonces`
 * (tabela global sem RLS, limpa após 7 dias pelo worker).
 */
export async function claimAbacateWebhookEvent(
  eventId: string,
  rawBody: Buffer | string,
): Promise<WebhookEventClaim> {
  const key = webhookEventKey(eventId);
  const digest = crypto.createHash('sha256').update(rawBody).digest('hex');
  const inserted = await pool.query<{ nonce: string }>(
    `INSERT INTO hmac_nonces (nonce, route, body_sha256, status)
     VALUES ($1, $2, $3, NULL)
     ON CONFLICT (nonce) DO NOTHING
     RETURNING nonce`,
    [key, WEBHOOK_EVENT_ROUTE, digest],
  );
  if (inserted.rows.length > 0) {
    return { status: 'fresh', key };
  }

  const existing = await pool.query<{
    body_sha256: string;
    status: number | null;
    age_sec: number;
  }>(
    `SELECT body_sha256,
            status,
            EXTRACT(EPOCH FROM (now() - created_at))::int AS age_sec
       FROM hmac_nonces
      WHERE nonce = $1 AND route = $2`,
    [key, WEBHOOK_EVENT_ROUTE],
  );
  const row = existing.rows[0];
  if (!row || row.body_sha256 !== digest) {
    return { status: 'conflict' };
  }
  if (row.status !== null) {
    return { status: 'duplicate', recordedStatus: row.status };
  }
  if (row.age_sec < WEBHOOK_STALE_SEC) {
    return { status: 'in_progress' };
  }

  const reclaimed = await pool.query(
    `UPDATE hmac_nonces
        SET created_at = now()
      WHERE nonce = $1
        AND route = $2
        AND status IS NULL
        AND created_at <= now() - make_interval(secs => $3::int)`,
    [key, WEBHOOK_EVENT_ROUTE, WEBHOOK_STALE_SEC],
  );
  return (reclaimed.rowCount ?? 0) > 0 ? { status: 'fresh', key } : { status: 'in_progress' };
}

export async function markAbacateWebhookEventStatus(
  key: string,
  status: number,
): Promise<void> {
  await pool.query(
    `UPDATE hmac_nonces SET status = $3 WHERE nonce = $1 AND route = $2`,
    [key, WEBHOOK_EVENT_ROUTE, status],
  );
}

export async function releaseAbacateWebhookEvent(key: string): Promise<void> {
  await pool.query(
    `DELETE FROM hmac_nonces WHERE nonce = $1 AND route = $2 AND status IS NULL`,
    [key, WEBHOOK_EVENT_ROUTE],
  );
}

/**
 * Confirma um pagamento da AbacatePay de forma atômica e idempotente.
 * Recusa confirmar sem valor esperado positivo para impedir bypass da checagem de montante.
 * Se for a primeira confirmação, grava também o evento no `audit_log` da org.
 */
export async function confirmAbacatePayment(
  gatewayPaymentId: string,
  raw: Record<string, unknown> = {},
  expectedAmountCents: number | null = null,
): Promise<ConfirmPaymentResult> {
  if (
    expectedAmountCents === null ||
    !Number.isInteger(expectedAmountCents) ||
    expectedAmountCents <= 0
  ) {
    return {
      outcome: 'amount_mismatch',
      ...(expectedAmountCents !== null ? { receivedAmountCents: expectedAmountCents } : {}),
    };
  }

  const res = await pool.query<{ result: ConfirmPaymentResult }>(
    'SELECT credit_confirm_payment($1, $2, $3::jsonb, $4::int) AS result',
    [ABACATEPAY_GATEWAY, gatewayPaymentId, JSON.stringify(raw), expectedAmountCents],
  );
  const result = res.rows[0]?.result;
  if (!result) {
    throw new Error('credit_confirm_payment não devolveu resultado');
  }

  if (result.outcome === 'confirmed' && result.orgId) {
    await withTenant(result.orgId, async (tx) => {
      await append(
        {
          orgId: result.orgId!,
          actorId: null,
          action: 'credit.purchase_confirmed',
          payload: {
            paymentId: result.paymentId,
            gateway: ABACATEPAY_GATEWAY,
            gatewayPaymentId,
            creditsGranted: result.creditsGranted,
            balance: result.balance,
          },
        },
        tx,
      );
    });
  } else if (result.outcome === 'amount_mismatch' && result.orgId) {
    await withTenant(result.orgId, async (tx) => {
      await append(
        {
          orgId: result.orgId!,
          actorId: null,
          action: 'credit.purchase_amount_mismatch',
          payload: {
            paymentId: result.paymentId,
            gateway: ABACATEPAY_GATEWAY,
            gatewayPaymentId,
            expectedAmountCents: result.expectedAmountCents,
            receivedAmountCents: result.receivedAmountCents,
          },
        },
        tx,
      );
    });
  }

  return result;
}

/**
 * Estorna um pagamento aprovado da AbacatePay de forma atômica e idempotente,
 * debitando os créditos recuperáveis da carteira e gravando no `audit_log`.
 */
export async function refundAbacatePayment(
  gatewayPaymentId: string,
  raw: Record<string, unknown> = {},
): Promise<RefundPaymentResult> {
  const res = await pool.query<{ result: RefundPaymentResult }>(
    'SELECT credit_refund_payment($1, $2, $3::jsonb) AS result',
    [ABACATEPAY_GATEWAY, gatewayPaymentId, JSON.stringify(raw)],
  );
  const result = res.rows[0]?.result;
  if (!result) {
    throw new Error('credit_refund_payment não devolveu resultado');
  }

  if (result.outcome === 'refunded' && result.orgId) {
    await withTenant(result.orgId, async (tx) => {
      await append(
        {
          orgId: result.orgId!,
          actorId: null,
          action: 'credit.purchase_refunded',
          payload: {
            paymentId: result.paymentId,
            gateway: ABACATEPAY_GATEWAY,
            gatewayPaymentId,
            creditsGranted: result.creditsGranted,
            debitedCredits: result.debitedCredits,
            unrecoveredCredits: result.unrecoveredCredits,
            balance: result.balance,
          },
        },
        tx,
      );
    });
  }

  return result;
}

/**
 * Marca um pagamento pendente como falho/expirado.
 */
export async function failAbacatePayment(
  gatewayPaymentId: string,
  targetStatus: 'failed',
  raw: Record<string, unknown> = {},
): Promise<FailPaymentResult> {
  const res = await pool.query<{ result: FailPaymentResult }>(
    'SELECT credit_fail_payment($1, $2, $3, $4::jsonb) AS result',
    [ABACATEPAY_GATEWAY, gatewayPaymentId, targetStatus, JSON.stringify(raw)],
  );
  const result = res.rows[0]?.result;
  if (!result) {
    throw new Error('credit_fail_payment não devolveu resultado');
  }
  return result;
}

/**
 * Consulta o status de um pagamento da org. Se ainda estiver `pending`,
 * consulta a AbacatePay para sincronizar confirmações/expirações mesmo antes
 * do webhook chegar.
 */
export async function getPixPaymentStatus(
  orgId: string,
  paymentId: string,
): Promise<PixPaymentStatusResult> {
  const existing = await withTenant(orgId, async (tx) => {
    const rows = await tx
      .select({
        id: creditPayments.id,
        gateway: creditPayments.gateway,
        gatewayPaymentId: creditPayments.gatewayPaymentId,
        packageCode: creditPayments.packageCode,
        amountCents: creditPayments.amountCents,
        creditsGranted: creditPayments.creditsGranted,
        status: creditPayments.status,
        confirmedAt: creditPayments.confirmedAt,
      })
      .from(creditPayments)
      .where(and(eq(creditPayments.id, paymentId), eq(creditPayments.orgId, orgId)))
      .limit(1);
    return rows[0] ?? null;
  });

  if (!existing) {
    throw new PaymentNotFoundError();
  }

  if (
    existing.status === 'pending' &&
    existing.gateway === ABACATEPAY_GATEWAY &&
    isAbacatePayConfigured()
  ) {
    try {
      const check = await checkPixCharge(existing.gatewayPaymentId);
      const normalized = check.status.toUpperCase();
      if (normalized === 'PAID' && check.amountCents !== null) {
        await confirmAbacatePayment(
          existing.gatewayPaymentId,
          { check: check.raw },
          check.amountCents,
        );
      } else if (normalized === 'EXPIRED' || normalized === 'CANCELLED') {
        await failAbacatePayment(existing.gatewayPaymentId, 'failed', { check: check.raw });
      }
    } catch {
      // Falha transitória na consulta ao gateway não quebra o polling do cliente;
      // o webhook ou a próxima tentativa sincronizam o estado.
    }
  }

  return withTenant(orgId, async (tx) => {
    const rows = await tx
      .select({
        id: creditPayments.id,
        gatewayPaymentId: creditPayments.gatewayPaymentId,
        packageCode: creditPayments.packageCode,
        amountCents: creditPayments.amountCents,
        creditsGranted: creditPayments.creditsGranted,
        status: creditPayments.status,
        confirmedAt: creditPayments.confirmedAt,
      })
      .from(creditPayments)
      .where(and(eq(creditPayments.id, paymentId), eq(creditPayments.orgId, orgId)))
      .limit(1);
    const payment = rows[0];
    if (!payment) throw new PaymentNotFoundError();

    const walletRes = await tx.execute(
      sql`SELECT balance FROM credit_wallets WHERE org_id = ${orgId}::uuid`,
    );
    const balance = Number((walletRes.rows[0] as { balance: number } | undefined)?.balance ?? 0);

    return {
      paymentId: payment.id,
      gatewayPaymentId: payment.gatewayPaymentId,
      packageCode: payment.packageCode,
      amountCents: payment.amountCents,
      creditsGranted: payment.creditsGranted,
      status: payment.status,
      confirmedAt: payment.confirmedAt ? payment.confirmedAt.toISOString() : null,
      balance,
    };
  });
}
