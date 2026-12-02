/**
 * Portão de autorização do disparo (docs/PLANO-AUTORIZACAO.md, F1).
 * Chamado DENTRO da transação do withIdempotency: lançar AuthorizationGateError
 * rola o run, a reserva de créditos e o audit de volta, e a Idempotency-Key não
 * é gravada — o cliente repete a mesma chave depois de provar a posse.
 */
import { and, eq, isNull } from 'drizzle-orm';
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
    .select({ id: authorizations.id, windowFrom: authorizations.windowFrom, windowTo: authorizations.windowTo })
    .from(authorizations)
    .where(and(eq(authorizations.assetId, asset.id), isNull(authorizations.revokedAt)));

  const t = now.getTime();
  const current = rows.find((r) => r.windowFrom.getTime() <= t && t < r.windowTo.getTime());
  if (current) return current.id;

  const lastEnded = rows
    .filter((r) => r.windowTo.getTime() <= t)
    .sort((a, b) => b.windowTo.getTime() - a.windowTo.getTime())[0];
  if (lastEnded) {
    throw new AuthorizationGateError('authorization_expired', 'Autorização do ativo fora da validade', {
      windowTo: lastEnded.windowTo.toISOString(),
    });
  }
  // Nenhuma, todas revogadas, ou só janela futura.
  throw new AuthorizationGateError('authorization_missing', 'Nenhuma autorização vigente para este ativo');
}
