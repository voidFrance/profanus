import crypto from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db/client';
import { users } from '@/db/schema';
import { apiError, internalError } from '@/lib/api-error';
import { hashPassword } from '@/lib/auth';
import { resolveClientIpFromHeaders } from '@/lib/client-ip';
import { LIMITS } from '@/lib/limits';
import { limit } from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

/**
 * Confirmação: troca a senha com o token do e-mail.
 *
 * O token vale uma vez e por 1 hora. Na mesma transação que troca a senha:
 *  - marca o token como usado (o link morre);
 *  - revoga TODAS as sessões daquele usuário.
 *
 * A revogação é o ponto. Quem redefine a senha está dizendo "o intruso não entra
 * mais" — se as sessões antigas sobrevivessem, ele continuaria dentro com o
 * cookie que já tinha.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const bodySchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128)
    .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, 'Password must contain lowercase, uppercase, and a digit'),
});

interface Linha {
  id: string;
  user_id: string;
}

export async function POST(request: Request): Promise<Response> {
  const ip = resolveClientIpFromHeaders(request.headers);
  const rl = await limit(`reset:confirm:${ip}`, 10, 3600);
  if (!rl.ok) return apiError('rate_limited', 'Too many attempts', 429);

  const parsed = await parseBodyLimited(request, bodySchema, LIMITS.auth);
  if (!parsed.ok) return parsed.response;

  const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest();

  try {
    const novoHash = await hashPassword(parsed.data.password);

    // O token é consumido por um UPDATE condicional: dois pedidos simultâneos com o
    // mesmo link não passam os dois (só um recebe a linha de volta).
    const consumido = await db.transaction(async (tx) => {
      const claimed = await tx.execute(sql`
        update password_resets set used_at = now()
        where token_hash = ${tokenHash} and used_at is null and expires_at > now()
        returning user_id
      `);
      const linha = (claimed.rows as unknown as Linha[])[0];
      if (!linha) return false;

      // users tem FORCE RLS: sem app.org_id o UPDATE afetaria zero linhas e a
      // rota devolveria 200 sem trocar a senha. Descobre a org via função estreita.
      const dono = await tx.execute(sql`
        select auth_lookup_user_org_by_id(${linha.user_id}::uuid) as org_id
      `);
      const orgId = (dono.rows as unknown as { org_id: string }[])[0]?.org_id;
      if (!orgId) throw new Error('usuario do token sem org');
      await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);

      const atualizado = await tx
        .update(users)
        .set({ passwordHash: novoHash })
        .where(eq(users.id, linha.user_id));
      if (atualizado.rowCount !== 1) throw new Error('falha ao atualizar a senha');

      await tx.execute(sql`
        update sessions set revoked_at = now()
        where user_id = ${linha.user_id} and revoked_at is null
      `);
      return true;
    });
    if (!consumido) return apiError('bad_request', 'Link invalido ou expirado', 400);

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
  } catch {
    return internalError();
  }
}
