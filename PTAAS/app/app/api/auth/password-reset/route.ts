import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { after, NextResponse } from 'next/server';
import { z } from 'zod';
import { db, pool } from '@/db/client';
import { apiError, internalError } from '@/lib/api-error';
import { CsrfError, requireCsrfForRequest } from '@/lib/csrf';
import { resolveClientIpFromHeaders } from '@/lib/client-ip';
import { LIMITS } from '@/lib/limits';
import { sendMail } from '@/lib/mail';
import { limit } from '@/lib/ratelimit';
import { parseBodyLimited } from '@/lib/validate';

/**
 * Pedido de redefinição de senha.
 *
 * Três decisiones que valem explicação:
 *
 * 1. A resposta é SEMPRE 202 `{ok:true}`, exista ou não a conta. Um 404 aqui
 *    transformaria este endpoint numa máquina de descobrir e-mails cadastrados —
 *    o mesmo cuidado que o registo não tem (lá o 409 diz "já existe").
 * 2. O token em claro só existe no link do e-mail; no banco fica o sha256. Quem
 *    ler a tabela não usa o token.
 * 3. Falha de e-mail não vira 500: se o Resend cair, a resposta continua 202 e o
 *    usuário pode pedir de novo. O erro fica no log de segurança.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const RESET_TTL_MS = 60 * 60 * 1000; // 1 hora
const RESET_MAX_PER_EMAIL = 3; // por hora, por e-mail (o alvo do spam de link)
const RESET_MAX_PER_IP = 30; // por hora, por IP: 10x o valor antigo, para NAT/escritorio

const bodySchema = z.object({
  email: z.string().trim().max(255).email().transform((v) => v.normalize('NFC').toLowerCase()),
});

function baseUrl(): string {
  const url = (process.env.PROFANUS_BASE_URL ?? '').trim();
  return (url.length > 0 ? url : 'https://profanus.com.br').replace(/\/+$/, '');
}

/** 429 com a janela que falta, igual em todos os limites. */
function tooMany(resetAt: Date): Response {
  const retryAfter = String(Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 1000)));
  return apiError(
    'rate_limited',
    'Too many reset requests',
    429,
    undefined,
    { 'Retry-After': retryAfter },
  );
}

export async function POST(request: Request): Promise<Response> {
  // CSRF primeiro: um pedido sem Origin/token nao consome o limite de ninguem.
  try {
    requireCsrfForRequest(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const parsed = await parseBodyLimited(request, bodySchema, LIMITS.auth);
  if (!parsed.ok) return parsed.response;
  const { email } = parsed.data;

  const ip = resolveClientIpFromHeaders(request.headers);
  // A chave do e-mail e hash: o limitador nao guarda PII.
  const emailKey = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);

  const byEmail = await limit(`reset:email:${emailKey}`, RESET_MAX_PER_EMAIL, 3600);
  if (!byEmail.ok) return tooMany(byEmail.resetAt);
  const byIp = await limit(`reset:ip:${ip}`, RESET_MAX_PER_IP, 3600);
  if (!byIp.ok) return tooMany(byIp.resetAt);

  try {
    const res = await pool.query<{ id: string }>(
      'SELECT id FROM auth_lookup_user_by_email($1)',
      [email],
    );
    const user = res.rows[0];

    if (user) {
      const token = crypto.randomBytes(32).toString('base64url');
      const tokenHash = crypto.createHash('sha256').update(token).digest();
      const expiresAt = new Date(Date.now() + RESET_TTL_MS);

      // pedidos antigos do mesmo usuário deixam de valer: só o último link presta.
      await db.execute(sql`update password_resets set used_at = now() where user_id = ${user.id} and used_at is null`);
      await db.execute(sql`
        insert into password_resets (user_id, token_hash, expires_at, requested_ip)
        values (${user.id}, ${tokenHash}, ${expiresAt}, ${ip})
      `);

      const link = `${baseUrl()}/redefinir?token=${token}`;
      const texto = [
        'Alguém pediu para redefinir a senha da sua conta no Profanus.',
        '',
        `Abra este link em até 1 hora: ${link}`,
        '',
        'Se não foi você, ignore este e-mail: a senha atual continua valendo.',
        'O link vale uma vez só e deixa de funcionar assim que a senha for trocada.',
      ].join('\n');

      const enviar = async () => {
        const envio = await sendMail({
          to: email,
          subject: 'Profanus - redefinir a senha',
          text: texto,
          html: `<p>Alguém pediu para redefinir a senha da sua conta no <strong>Profanus</strong>.</p><p><a href="${link}">Redefinir a senha</a> (vale 1 hora)</p><p>Se não foi você, ignore: a senha atual continua valendo.</p>`,
        });
        if (!envio.ok) {
          console.warn(JSON.stringify({ ev: 'reset_mail_failed', ip, error: envio.error }));
        }
      };
      // O envio não pode ficar no caminho da resposta: a latência do Resend
      // distinguia conta existente de inexistente. Em teste, fora do contexto
      // de request do Next, executa inline.
      try {
        after(enviar);
      } catch {
        await enviar();
      }
    }

    return NextResponse.json({ ok: true }, { status: 202, headers: NO_STORE });
  } catch {
    return internalError();
  }
}
