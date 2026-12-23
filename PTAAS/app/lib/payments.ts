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
import { and, desc, eq, gte, sql } from 'drizzle-orm';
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
 * Confirma um pagamento da AbacatePay de forma atômica e idempotente.
 * Se for a primeira confirmação, grava também o evento no `audit_log` da org.
 */
export async function confirmAbacatePayment(
  gatewayPaymentId: string,
  raw: Record<string, unknown> = {},
  expectedAmountCents: number | null = null,
): Promise<ConfirmPaymentResult> {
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
      if (normalized === 'PAID') {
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

export interface PendingPaymentRow {
  id: string;
  orgId: string;
  gatewayPaymentId: string;
  amountCents: number;
  creditsGranted: number;
  createdAt: Date;
}

export interface ReconcilePaymentsOptions {
  limit?: number | undefined;
  maxAgeHours?: number | undefined;
  orgId?: string | undefined;
  checkCharge?: typeof checkPixCharge | undefined;
  listPending?:
    | ((limit: number, maxAgeHours: number, orgId?: string) => Promise<PendingPaymentRow[]>)
    | undefined;
  confirmPayment?: typeof confirmAbacatePayment | undefined;
  failPayment?: typeof failAbacatePayment | undefined;
}

export interface ReconcilePaymentsResult {
  checked: number;
  confirmed: number;
  alreadyApproved: number;
  failed: number;
  stillPending: number;
  amountMismatches: number;
  errors: number;
}

function clampReconcileInt(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isUndefinedFunctionError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === '42883'
  );
}

/**
 * Lista pagamentos Pix pendentes recentes da AbacatePay.
 * - Com `orgId`: usa `withTenant(orgId)` (RLS) ordenado do mais recente ao mais antigo.
 * - Sem `orgId`: usa `credit_list_pending_payments` (migration 0021) com fallback
 *   por org via `withTenant` caso a migration ainda não tenha sido aplicada.
 */
export async function listPendingAbacatePayments(
  limit = 50,
  maxAgeHours = 72,
  orgId?: string,
): Promise<PendingPaymentRow[]> {
  const safeLimit = clampReconcileInt(limit, 50, 1, 200);
  const safeHours = clampReconcileInt(maxAgeHours, 72, 1, 720);
  const cutoff = new Date(Date.now() - safeHours * 60 * 60 * 1000);

  if (orgId) {
    return withTenant(orgId, async (tx) => {
      const rows = await tx
        .select({
          id: creditPayments.id,
          orgId: creditPayments.orgId,
          gatewayPaymentId: creditPayments.gatewayPaymentId,
          amountCents: creditPayments.amountCents,
          creditsGranted: creditPayments.creditsGranted,
          createdAt: creditPayments.createdAt,
        })
        .from(creditPayments)
        .where(
          and(
            eq(creditPayments.orgId, orgId),
            eq(creditPayments.gateway, ABACATEPAY_GATEWAY),
            eq(creditPayments.status, 'pending'),
            gte(creditPayments.createdAt, cutoff),
          ),
        )
        .orderBy(desc(creditPayments.createdAt))
        .limit(safeLimit);
      return rows;
    });
  }

  try {
    const res = await pool.query<{
      id: string;
      org_id: string;
      gateway_payment_id: string;
      amount_cents: number;
      credits_granted: number;
      created_at: Date | string;
    }>(
      `SELECT id::text AS id,
              org_id::text AS org_id,
              gateway_payment_id,
              amount_cents,
              credits_granted,
              created_at
         FROM credit_list_pending_payments($1, $2, $3)`,
      [ABACATEPAY_GATEWAY, safeLimit, safeHours],
    );
    return res.rows.map((r) => ({
      id: r.id,
      orgId: r.org_id,
      gatewayPaymentId: r.gateway_payment_id,
      amountCents: Number(r.amount_cents),
      creditsGranted: Number(r.credits_granted),
      createdAt: r.created_at instanceof Date ? r.created_at : new Date(r.created_at),
    }));
  } catch (err) {
    if (!isUndefinedFunctionError(err)) throw err;
  }

  // Fallback seguro quando a migration 0021 ainda não foi aplicada.
  const orgRes = await pool.query<{ id: string }>('SELECT id::text AS id FROM orgs ORDER BY created_at DESC');
  const collected: PendingPaymentRow[] = [];
  for (const org of orgRes.rows) {
    if (collected.length >= safeLimit) break;
    const rows = await listPendingAbacatePayments(safeLimit - collected.length, safeHours, org.id);
    collected.push(...rows);
  }
  return collected
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .slice(0, safeLimit);
}

/**
 * Reconcilia pagamentos Pix pendentes na AbacatePay:
 *   - PAID               -> confirma pagamento e credita carteira (idempotente)
 *   - EXPIRED / CANCELLED -> marca pagamento como failed
 *   - PENDING            -> mantém pendente para próxima rodada
 *
 * Falhas transitórias de um item não interrompem os demais.
 */
export async function reconcilePendingAbacatePayments(
  options: ReconcilePaymentsOptions = {},
): Promise<ReconcilePaymentsResult> {
  const checkCharge = options.checkCharge ?? checkPixCharge;
  if (!options.checkCharge && !isAbacatePayConfigured()) {
    throw new AbacatePayNotConfiguredError();
  }

  const limit = clampReconcileInt(options.limit, 50, 1, 200);
  const maxAgeHours = clampReconcileInt(options.maxAgeHours, 72, 1, 720);
  const listFn = options.listPending ?? listPendingAbacatePayments;
  const confirmFn = options.confirmPayment ?? confirmAbacatePayment;
  const failFn = options.failPayment ?? failAbacatePayment;

  const pending = await listFn(limit, maxAgeHours, options.orgId);
  const stats: ReconcilePaymentsResult = {
    checked: 0,
    confirmed: 0,
    alreadyApproved: 0,
    failed: 0,
    stillPending: 0,
    amountMismatches: 0,
    errors: 0,
  };

  for (const payment of pending) {
    stats.checked += 1;
    try {
      const check = await checkCharge(payment.gatewayPaymentId);
      const normalized = check.status.toUpperCase();

      if (normalized === 'PAID') {
        const res = await confirmFn(
          payment.gatewayPaymentId,
          { reconcile: check.raw },
          check.amountCents,
        );
        if (res.outcome === 'confirmed') {
          stats.confirmed += 1;
        } else if (res.outcome === 'already_approved') {
          stats.alreadyApproved += 1;
        } else if (res.outcome === 'amount_mismatch') {
          stats.amountMismatches += 1;
        }
      } else if (normalized === 'EXPIRED' || normalized === 'CANCELLED') {
        const res = await failFn(payment.gatewayPaymentId, 'failed', { reconcile: check.raw });
        if (res.outcome === 'updated') {
          stats.failed += 1;
        }
      } else {
        stats.stillPending += 1;
      }
    } catch {
      stats.errors += 1;
    }
  }

  return stats;
}

/**
 * Sincronização best-effort ao abrir /creditos: se o usuário fechou a aba do Pix
 * depois de pagar e voltou à carteira, credita imediatamente antes de renderizar.
 */
export async function syncOrgPendingPayments(orgId: string, limit = 3): Promise<void> {
  if (!isAbacatePayConfigured()) return;
  try {
    await reconcilePendingAbacatePayments({ orgId, limit, maxAgeHours: 24 });
  } catch {
    // Nunca impede o carregamento da carteira se o gateway estiver indisponível.
  }
}
