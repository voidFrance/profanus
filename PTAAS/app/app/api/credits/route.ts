/**
 * GET /api/credits — saldo da carteira, extrato (últimas 50 transações) e os
 * pacotes à venda. Fonte da UI de créditos (F2). Leitura pura: nenhuma mutação
 * aqui; compras nascem no gateway (F2) e ajustes, no operador.
 */
import { asc, desc, eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { withTenant } from '@/db/client';
import { creditPackages, creditTransactions } from '@/db/schema';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';
import {
  getClientIp,
  limitApiKey,
  limitIpAndUser,
  rateLimitExceededResponse,
} from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET(request: Request) {
  let auth: RequestAuth | Response;
  try {
    auth = await requireRequestAuth(request, { scope: 'read' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
  if (auth instanceof Response) return auth;

  const rl =
    auth.via === 'api_key' && auth.keyId
      ? await limitApiKey(auth.keyId, 'credits:read', 240, 60)
      : await limitIpAndUser({
          scope: 'credits:read',
          ip: getClientIp(request),
          userId: auth.userId,
          userMax: 240,
          ipMax: 480,
          windowSec: 60,
        });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  try {
    const { balance, transactions, packages } = await withTenant(auth.orgId, async (tx) => {
      // Sem carteira (org nunca comprou): saldo 0, não erro.
      const walletRes = await tx.execute(
        sql`SELECT balance FROM credit_wallets WHERE org_id = ${auth.orgId}::uuid`,
      );
      const wallet = walletRes.rows[0] as { balance: number } | undefined;

      const transactions = await tx
        .select({
          id: creditTransactions.id,
          kind: creditTransactions.kind,
          delta: creditTransactions.delta,
          balanceAfter: creditTransactions.balanceAfter,
          reference: creditTransactions.reference,
          createdAt: creditTransactions.createdAt,
        })
        .from(creditTransactions)
        .where(eq(creditTransactions.orgId, auth.orgId))
        .orderBy(desc(creditTransactions.createdAt))
        .limit(50);

      // Global por desenho (sem RLS): o catálogo é o mesmo para todas as orgs.
      const packages = await tx
        .select({
          code: creditPackages.code,
          name: creditPackages.name,
          priceCents: creditPackages.priceCents,
          credits: creditPackages.credits,
          bonusCredits: creditPackages.bonusCredits,
          kind: creditPackages.kind,
        })
        .from(creditPackages)
        .where(eq(creditPackages.active, true))
        .orderBy(asc(creditPackages.sort));

      return { balance: wallet?.balance ?? 0, transactions, packages };
    });

    return NextResponse.json({ balance, transactions, packages }, { status: 200, headers: NO_STORE });
  } catch {
    return internalError();
  }
}
