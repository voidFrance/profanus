// Helpers dos testes de cadastro: o e-mail real não sai; a confirmação é feita
// pelo mesmo caminho transacional da rota, sem depender do token em claro.
import { eq } from 'drizzle-orm';
import { db } from '../db/client.ts';
import { pendingRegistrations } from '../db/schema.ts';
import { finalizePendingRegistration } from '../lib/registration.ts';

export function disableOutboundMail(): void {
  process.env.RESEND_API_KEY = '';
}

export async function completeRegistrationForTest(
  email: string,
): Promise<{ orgId: string; userId: string; setupToken: string }> {
  const [pending] = await db
    .select()
    .from(pendingRegistrations)
    .where(eq(pendingRegistrations.email, email))
    .limit(1);
  if (!pending) throw new Error(`cadastro pendente nao encontrado: ${email}`);
  return finalizePendingRegistration(pending);
}

export async function clearPendingRegistration(email: string): Promise<void> {
  await db.delete(pendingRegistrations).where(eq(pendingRegistrations.email, email));
}