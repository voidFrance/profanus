import crypto from 'node:crypto';
import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import { db, pool, type DbTransaction } from '../db/client.ts';
import { orgs, pendingRegistrations, users } from '../db/schema.ts';
import { hashPassword } from './auth.ts';
import { ensureWallet } from './credits.ts';
import { recordConsents } from './consent.ts';

/** O link de confirmação vale 24 h; o token em claro só existe no e-mail. */
export const REGISTRATION_TTL_MS = 24 * 60 * 60 * 1000;

export type PendingRegistration = typeof pendingRegistrations.$inferSelect;

export interface PendingRegistrationInput {
  email: string;
  orgName: string;
  acceptedTerms: string;
  acceptedPrivacy: string;
  ip: string | null;
  ua: string | null;
}

export function hashRegistrationToken(token: string): Buffer {
  return crypto.createHash('sha256').update(token).digest();
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

/** Procura global por e-mail via função SECURITY DEFINER estreita (0021). */
export async function findUserByEmail(email: string): Promise<{ id: string } | undefined> {
  const res = await pool.query<{ id: string }>(
    'SELECT id FROM auth_lookup_user_by_email($1)',
    [email],
  );
  return res.rows[0];
}

/**
 * Invalida o pedido anterior do mesmo e-mail e cria outro. O token em claro é
 * devolvido uma única vez para o e-mail; no banco fica apenas o sha256.
 */
export async function createPendingRegistration(
  input: PendingRegistrationInput,
): Promise<{ token: string; expiresAt: Date }> {
  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + REGISTRATION_TTL_MS);

  await db.transaction(async (tx) => {
    await tx
      .update(pendingRegistrations)
      .set({ usedAt: new Date() })
      .where(
        and(eq(pendingRegistrations.email, input.email), isNull(pendingRegistrations.usedAt)),
      );

    await tx.insert(pendingRegistrations).values({
      email: input.email,
      orgName: input.orgName,
      acceptedTerms: input.acceptedTerms,
      acceptedPrivacy: input.acceptedPrivacy,
      tokenHash: hashRegistrationToken(token),
      expiresAt,
      requestedIp: input.ip,
      userAgent: input.ua,
    });
  });

  return { token, expiresAt };
}

/** Cria org + carteira + usuário + consentimentos na transação do chamador. */
async function createAccount(
  tx: DbTransaction,
  pending: PendingRegistration,
): Promise<{ orgId: string; userId: string; setupToken: string }> {
  const [org] = await tx
    .insert(orgs)
    .values({ name: pending.orgName, slug: slugify(pending.orgName) })
    .returning({ id: orgs.id });
  if (!org) throw new Error('Failed to create organization');

  // O INSERT em users e o restante do tenant exigem app.org_id sob FORCE RLS.
  // set_config com is_local=true: vale só nesta transação.
  await tx.execute(sql`SELECT set_config('app.org_id', ${org.id}, true)`);

  await ensureWallet(tx, org.id);

  // A senha é definida pelo dono do e-mail depois da confirmação. Até lá a
  // conta recebe um segredo aleatório que ninguém conhece: quem iniciou o
  // cadastro não pode entrar mesmo que a vítima clique no link.
  const unusablePassword = await hashPassword(crypto.randomBytes(32).toString('base64url'));
  const [user] = await tx
    .insert(users)
    .values({
      orgId: org.id,
      email: pending.email,
      passwordHash: unusablePassword,
      role: 'owner',
    })
    .returning({ id: users.id });
  if (!user) throw new Error('Failed to create user');

  await recordConsents(tx, {
    userId: user.id,
    orgId: org.id,
    ip: pending.requestedIp,
    ua: pending.userAgent,
    versions: { terms: pending.acceptedTerms, privacy: pending.acceptedPrivacy },
  });

  // Token de definição de senha: o link de confirmação leva a este passo.
  const setupToken = crypto.randomBytes(32).toString('base64url');
  const setupHash = crypto.createHash('sha256').update(setupToken).digest();
  await tx.execute(sql`
    INSERT INTO password_resets (user_id, token_hash, expires_at, requested_ip)
    VALUES (${user.id}, ${setupHash}, ${new Date(Date.now() + 60 * 60 * 1000)}, ${pending.requestedIp})
  `);

  return { orgId: org.id, userId: user.id, setupToken };
}

/** Conclui um pedido já carregado (atalho de teste; o fluxo real usa o token). */
export async function finalizePendingRegistration(
  pending: PendingRegistration,
): Promise<{ orgId: string; userId: string; setupToken: string }> {
  return db.transaction(async (tx) => {
    await tx
      .update(pendingRegistrations)
      .set({ usedAt: new Date() })
      .where(eq(pendingRegistrations.id, pending.id));
    return createAccount(tx, pending);
  });
}

/**
 * Consome o token de forma atômica e cria a conta na mesma transação. Se a
 * criação falhar, o used_at volta atrás junto com o rollback.
 */
export async function completePendingRegistration(
  token: string,
): Promise<
  { orgId: string; userId: string; setupToken?: string; alreadyRegistered?: boolean } | null
> {
  const tokenHash = hashRegistrationToken(token);
  return db.transaction(async (tx) => {
    const [pending] = await tx
      .update(pendingRegistrations)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(pendingRegistrations.tokenHash, tokenHash),
          isNull(pendingRegistrations.usedAt),
          gt(pendingRegistrations.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!pending) return null;

    // Outra pessoa pode ter concluído o cadastro entre o pedido e o clique.
    const existingRes = await tx.execute(
      sql`SELECT id, org_id AS "orgId" FROM auth_lookup_user_by_email(${pending.email})`,
    );
    const existing = existingRes.rows[0] as { id: string; orgId: string } | undefined;
    if (existing) {
      return { orgId: existing.orgId, userId: existing.id, alreadyRegistered: true };
    }

    return createAccount(tx, pending);
  });
}