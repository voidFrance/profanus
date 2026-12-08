/**
 * POST /api/internal/deliver — entrega um run ao cliente (máquina-a-máquina, HMAC).
 *
 *   1. HMAC com nonce (ts.nonce.body); o nonce é reivindicado antes de qualquer efeito.
 *   2. Corpo `{ run_id, email? }` (sem email vai para o owner da org).
 *   3. O run tem de ter terminado (`done`, ou `error` = relatório parcial com cobertura).
 *   4. Relatório: reutiliza o selado em `reports`, ou gera/sela agora (sha256 + front-matter).
 *   5. Token de portal (30 dias, revogável por org) → link `<base>/p/<token>`.
 *   6. E-mail pelo Resend. Se a chave faltar ou o envio falhar, a entrega NÃO falha:
 *      grava `deliveries.state = 'failed'` e devolve o link para o operador copiar.
 *
 * O claim do nonce acontece antes do e-mail; um replay com o mesmo nonce responde
 * 200 idempotente sem reenviar. O e-mail fica fora de qualquer transação de banco.
 */
import { z } from 'zod';
import { apiError, conflict, internalError, notFound } from '../api-error.ts';
import { readSignedBody, type DeliveryNonceClaim } from '../hmac.ts';
import { LIMITS } from '../limits.ts';
import type { Mailer } from '../mailer.ts';
import { issuePortalToken, PORTAL_TOKEN_TTL_SEC } from '../portal-token.ts';
import { validationErrorResponse } from '../validate.ts';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export const deliverSchema = z.object({
  run_id: z.string().uuid(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
});

export interface DeliverRun {
  id: string;
  orgId: string;
  state: string;
  assetValue: string;
}

export interface StoredReport {
  id: string;
  sha256: string;
  markdown: string;
  createdAt: Date;
  /** true = já existia (reutilizado), false = selado agora. */
  reused: boolean;
}

export interface DeliveryRecord {
  id: string;
  state: 'sent' | 'failed';
  email: string;
  sentAt: Date;
  error: string | null;
}

export interface DeliverStore {
  /** Lookup sem tenant: o run revela a org. */
  findRun(runId: string): Promise<DeliverRun | null>;
  findExistingDelivery?(orgId: string, runId: string): Promise<DeliveryRecord | null>;
  getOrCreateReport(run: DeliverRun): Promise<StoredReport>;
  defaultRecipient(orgId: string): Promise<string | null>;
  recordDelivery(input: {
    orgId: string;
    runId: string;
    reportId: string;
    sha256: string;
    email: string;
    state: 'sent' | 'failed';
    error: string | null;
    providerId: string | null;
    sentAt: Date;
  }): Promise<DeliveryRecord>;
}

export interface DeliverNonce {
  /**
   * Reivindica o nonce: 'fresh' = processar, 'idempotent' = já concluído,
   * 'in_progress' = outra tentativa em curso, 'conflict' = corpo diferente.
   */
  claim(nonce: string, route: string, rawBody: string): Promise<DeliveryNonceClaim>;
  markStatus?(nonce: string, status: number): Promise<void>;
}

export interface DeliverDeps {
  store: DeliverStore;
  mailer: Mailer;
  nonce: DeliverNonce;
  /** Origem pública sem barra final (PROFANUS_BASE_URL). Sem ela usa a origem do pedido. */
  baseUrl?: string | undefined;
  portalSecret?: string | undefined;
  now?: (() => Date) | undefined;
}

const FINISHED_STATES = new Set(['done', 'error']);
const NONCE_ROUTE = 'operator-deliver';

export function reportFilename(runId: string, at: Date): string {
  return `profanus-${runId}-${at.toISOString().slice(0, 10)}.md`;
}

function publicOrigin(request: Request, configured: string | undefined): string {
  const raw = configured?.trim();
  if (raw) return raw.replace(/\/+$/, '');
  return new URL(request.url).origin;
}

export interface AutoDeliverResult {
  ok: true;
  idempotent: boolean;
  runId: string;
  portalUrl?: string;
  expiresAt?: Date;
  reportId?: string;
  delivery?: DeliveryRecord;
}

/**
 * Entrega automática ao final de um run `done` (chamada por /api/internal/run-callback).
 * Idempotente pela entrega já gravada para `(orgId, runId)`: se já existe linha em
 * `deliveries`, devolve sem reenviar e-mail nem duplicar registro. Falha de e-mail
 * grava `state = 'failed'` e devolve `portalUrl` sem derrubar o callback.
 */
export async function deliverCompletedRun(
  input: { runId: string; orgId: string; baseUrl?: string | undefined },
  deps: {
    store: DeliverStore;
    mailer: Mailer;
    portalSecret?: string | undefined;
    now?: (() => Date) | undefined;
  },
): Promise<AutoDeliverResult | null> {
  const existing = deps.store.findExistingDelivery
    ? await deps.store.findExistingDelivery(input.orgId, input.runId)
    : null;
  if (existing) {
    return { ok: true, idempotent: true, runId: input.runId, delivery: existing };
  }

  const run = await deps.store.findRun(input.runId);
  if (!run || !FINISHED_STATES.has(run.state)) return null;

  const email = await deps.store.defaultRecipient(run.orgId);
  if (!email) return null;

  const now = deps.now ?? (() => new Date());
  const report = await deps.store.getOrCreateReport(run);

  const issuedAt = now();
  const { token, expiresAt } = issuePortalToken(run.orgId, {
    secret: deps.portalSecret,
    nowSec: Math.floor(issuedAt.getTime() / 1000),
    ttlSec: PORTAL_TOKEN_TTL_SEC,
  });
  const origin = (input.baseUrl ?? process.env.PROFANUS_BASE_URL ?? 'https://profanus.com.br')
    .trim()
    .replace(/\/+$/, '');
  const portalUrl = `${origin}/p/${token}`;

  let mail: Awaited<ReturnType<Mailer>>;
  try {
    mail = await deps.mailer({
      to: email,
      portalUrl,
      runId: run.id,
      sha256: report.sha256,
      assetValue: run.assetValue,
      attachment: { filename: reportFilename(run.id, report.createdAt), content: report.markdown },
    });
  } catch {
    mail = { ok: false, error: 'mailer atirou uma exceção' };
  }

  const delivery = await deps.store.recordDelivery({
    orgId: run.orgId,
    runId: run.id,
    reportId: report.id,
    sha256: report.sha256,
    email,
    state: mail.ok ? 'sent' : 'failed',
    error: mail.ok ? null : mail.error,
    providerId: mail.ok ? mail.providerId : null,
    sentAt: now(),
  });

  return {
    ok: true,
    idempotent: false,
    runId: run.id,
    portalUrl,
    expiresAt,
    reportId: report.id,
    delivery,
  };
}

export async function handleDeliver(request: Request, deps: DeliverDeps): Promise<Response> {
  const signed = await readSignedBody(request, LIMITS.assets);
  if (!signed.ok) return signed.response;

  let json: unknown;
  try {
    json = JSON.parse(signed.rawBody);
  } catch {
    return validationErrorResponse([{ field: 'body', message: 'Invalid JSON body' }], 400);
  }
  const parsed = deliverSchema.safeParse(json);
  if (!parsed.success) {
    return validationErrorResponse(
      parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.map(String).join('.') : 'body',
        message: issue.message,
      })),
      400,
    );
  }
  const input = parsed.data;
  const now = deps.now ?? (() => new Date());
  // Só a tentativa que obteve 'fresh' pode marcar falha; um erro pré-claim
  // (ou um replay idempotente) não pode rebaixar um nonce já concluído.
  let claimed = false;

  try {
    const run = await deps.store.findRun(input.run_id);
    if (!run) return notFound('Run not found');
    if (!FINISHED_STATES.has(run.state)) {
      return conflict(`Run ainda não terminou (estado: ${run.state}); entregar só depois de done/error`);
    }

    // Validação antes do nonce: um 400 de destinatário não pode consumir a tentativa.
    const email = input.email ?? (await deps.store.defaultRecipient(run.orgId));
    if (!email) {
      return validationErrorResponse(
        [{ field: 'email', message: 'Sem destinatário: passe email ou crie um utilizador owner na org' }],
        400,
      );
    }

    // O nonce distingue concluído (200) de falha/em andamento: um erro depois
    // daqui não vira "sucesso idempotente" sem entrega.
    const claim = await deps.nonce.claim(signed.nonce, NONCE_ROUTE, signed.rawBody);
    if (claim === 'conflict') {
      return apiError('conflict', 'Nonce already used with a different body', 409, {
        code: 'nonce_conflict',
      });
    }
    if (claim === 'in_progress') {
      return Response.json(
        { code: 'nonce_in_progress', message: 'Entrega em andamento; tente de novo em instantes' },
        { status: 409, headers: { ...NO_STORE, 'Retry-After': '60' } },
      );
    }
    if (claim === 'idempotent') {
      return Response.json({ ok: true, idempotent: true }, { status: 200, headers: NO_STORE });
    }
    claimed = true;

    const report = await deps.store.getOrCreateReport(run);

    const issuedAt = now();
    const { token, expiresAt } = issuePortalToken(run.orgId, {
      secret: deps.portalSecret,
      nowSec: Math.floor(issuedAt.getTime() / 1000),
      ttlSec: PORTAL_TOKEN_TTL_SEC,
    });
    const portalUrl = `${publicOrigin(request, deps.baseUrl)}/p/${token}`;

    // Fora de transação: o Resend pode demorar; o nonce já está reivindicado.
    let mail: Awaited<ReturnType<Mailer>>;
    try {
      mail = await deps.mailer({
        to: email,
        portalUrl,
        runId: run.id,
        sha256: report.sha256,
        assetValue: run.assetValue,
        attachment: { filename: reportFilename(run.id, report.createdAt), content: report.markdown },
      });
    } catch {
      mail = { ok: false, error: 'mailer atirou uma exceção' };
    }

    const delivery = await deps.store.recordDelivery({
      orgId: run.orgId,
      runId: run.id,
      reportId: report.id,
      sha256: report.sha256,
      email,
      state: mail.ok ? 'sent' : 'failed',
      error: mail.ok ? null : mail.error,
      providerId: mail.ok ? mail.providerId : null,
      sentAt: now(),
    });

    try {
      await deps.nonce.markStatus?.(signed.nonce, mail.ok ? 200 : 500);
    } catch {
      // O status é diagnóstico; a entrega e o nonce já estão gravados.
    }

    return Response.json(
      {
        ok: true,
        idempotent: false,
        runId: run.id,
        report: { id: report.id, sha256: report.sha256, createdAt: report.createdAt, reused: report.reused },
        portalUrl,
        expiresAt,
        delivery,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch (err) {
    if (claimed) {
      try {
        await deps.nonce.markStatus?.(signed.nonce, 500);
      } catch {
        // melhor esforço: o nonce pendente expira e libera retry em 10 min.
      }
    }
    if (err instanceof Error && /PORTAL_SECRET/.test(err.message)) {
      return apiError('internal_error', 'Segredo do portal não configurado (PROFANUS_PORTAL_SECRET)', 500);
    }
    return internalError();
  }
}