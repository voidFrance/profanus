/**
 * Portão de autorização do disparo (docs/PLANO-AUTORIZACAO.md, F1).
 * Chamado DENTRO da transação do withIdempotency: lançar AuthorizationGateError
 * rola o run, a reserva de créditos e o audit de volta, e a Idempotency-Key não
 * é gravada — o cliente repete a mesma chave depois de provar a posse.
 */
import { createHash } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';
import { authorizations } from '../db/schema.ts';

export type AuthorizationGateCode =
  | 'ownership_unproven'
  | 'authorization_missing'
  | 'authorization_expired';

export class AuthorizationGateError extends Error {
  readonly code: AuthorizationGateCode;
  readonly detail: Record<string, unknown>;

  constructor(
    code: AuthorizationGateCode,
    message: string,
    detail: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'AuthorizationGateError';
    this.code = code;
    this.detail = detail;
  }
}

/**
 * O portão vale por padrão: a posse do ativo é pré-condição do disparo. Ficou
 * atrás de `PROFANUS_REQUIRE_AUTHORIZATION=1` apenas na primeira semana (F1);
 * desde 02/12/2026 desligar exige dizer `0` — esquecer de ligar deixou de ser
 * possível. Lido por pedido (não no load do módulo): os testes ligam/desligam
 * sem reimportar.
 */
export function authorizationRequired(): boolean {
  const flag = (process.env.PROFANUS_REQUIRE_AUTHORIZATION ?? '').trim().toLowerCase();
  return flag !== '0' && flag !== 'false';
}

export interface GateAsset {
  id: string;
  orgId: string;
  verifiedAt: Date | null;
  verificationExpiresAt: Date | null;
}

/** Devolve o id da autorização vigente ou lança AuthorizationGateError. */
export async function assertRunAuthorized(
  tx: DbTransaction,
  asset: GateAsset,
  now: Date = new Date(),
): Promise<string> {
  if (asset.verifiedAt === null || asset.verificationExpiresAt === null) {
    throw new AuthorizationGateError('ownership_unproven', 'Posse do ativo não comprovada');
  }
  if (asset.verificationExpiresAt.getTime() <= now.getTime()) {
    throw new AuthorizationGateError(
      'ownership_unproven',
      'Prova de posse vencida; verifique o ativo de novo',
      { reason: 'expired', expiredAt: asset.verificationExpiresAt.toISOString() },
    );
  }

  // RLS (withTenant) já prende à org; asset_id prende ao ativo.
  const rows = await tx
    .select({
      id: authorizations.id,
      windowFrom: authorizations.windowFrom,
      windowTo: authorizations.windowTo,
      revokedAt: authorizations.revokedAt,
    })
    .from(authorizations)
    .where(eq(authorizations.assetId, asset.id));

  const t = now.getTime();
  const live = rows.filter((r) => r.revokedAt === null);
  const current = live.find((r) => r.windowFrom.getTime() <= t && t < r.windowTo.getTime());
  if (current) return current.id;

  // Self-service: a UI não tem como assinar uma autorização. Um ativo cuja posse
  // acabou de ser provada e que NUNCA teve autorização é autorizado pela própria
  // prova — a linha nasce aqui, com a janela da verificação, e o run passa a
  // apontar para ela. O contrato do plano Operado substitui esta por outra mais
  // ampla; revogada a autorização, o portão volta a recusar (não ressuscita).
  if (rows.length === 0) {
    const [created] = await tx
      .insert(authorizations)
      .values({
        orgId: asset.orgId,
        assetId: asset.id,
        signedByName: 'Prova de posse (self-service)',
        signedByRole: 'owner',
        // A constraint exige 11 ou 14 dígitos: o self-service não pede CPF/CNPJ, e o
        // contrato assinado (plano Operado) substitui esta autorização com o documento real.
        signedByDoc: '00000000000',
        signedByEmail: '',
        // Não há PDF: o hash identifica a declaração que autorizou (a prova de posse).
        pdfSha256: createHash('sha256').update(`self-service:${asset.id}:${asset.verifiedAt.toISOString()}`).digest('hex'),
        windowFrom: asset.verifiedAt,
        windowTo: asset.verificationExpiresAt,
      })
      .returning({ id: authorizations.id });
    if (!created) throw new Error('Failed to create authorization');
    return created.id;
  }

  const lastEnded = live
    .filter((r) => r.windowTo.getTime() <= t)
    .sort((a, b) => b.windowTo.getTime() - a.windowTo.getTime())[0];
  if (lastEnded) {
    throw new AuthorizationGateError('authorization_expired', 'Autorização do ativo fora da validade', {
      windowTo: lastEnded.windowTo.toISOString(),
    });
  }
  // Todas revogadas, ou só janela futura.
  throw new AuthorizationGateError('authorization_missing', 'Nenhuma autorização vigente para este ativo');
}
