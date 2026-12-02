/**
 * Portão de autorização do disparo (docs/PLANO-AUTORIZACAO.md, F1).
 * Chamado DENTRO da transação do withIdempotency: lançar AuthorizationGateError
 * rola o run, a reserva de créditos e o audit de volta, e a Idempotency-Key não
 * é gravada — o cliente repete a mesma chave depois de provar a posse.
 */
import { eq } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';
import { authorizations } from '../db/schema.ts';
import { consentGrandfathered, hasCurrentConsent } from './consent.ts';

export type AuthorizationGateCode =
  | 'consent_required'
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

/**
 * Devolve o id da autorização vigente ou lança AuthorizationGateError, nesta
 * ordem: aceite dos Termos → posse → autorização. `actorId` null = chave de API
 * sem dono, e o aceite vale pela org.
 */
export async function assertRunAuthorized(
  tx: DbTransaction,
  asset: GateAsset,
  actorId: string | null,
  now: Date = new Date(),
): Promise<string> {
  if (!(await hasCurrentConsent(tx, actorId)) && !(await consentGrandfathered(tx, asset.id, now))) {
    throw new AuthorizationGateError(
      'consent_required',
      'Aceite a versão corrente dos Termos e da Política de Privacidade',
      { acceptAt: '/termos' },
    );
  }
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

  // Sem autorização nenhuma: quem tem poderes declara em POST
  // /api/assets/:id/authorization. A prova de posse sozinha não autoriza mais
  // (0009): as autorizações self-service já criadas seguem valendo.
  if (rows.length === 0) {
    throw new AuthorizationGateError(
      'authorization_missing',
      'Nenhuma autorização declarada para este ativo',
      { declareAt: `/api/assets/${asset.id}/authorization` },
    );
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
