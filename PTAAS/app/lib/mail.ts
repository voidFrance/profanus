/**
 * Envio de e-mail pelo Resend, sem SDK: um POST e nada mais.
 *
 * Regra que vale a pena guardar: e-mail NUNCA derruba a requisição que o pediu.
 * Sem chave, com o Resend fora do ar, com o domínio não verificado — a função
 * devolve `{ ok: false, error }` e quem chamou segue. Um pedido de redefinição
 * que devolve 500 porque o e-mail falhou é pior do que um pedido silencioso:
 * além de não mandar, ainda conta ao atacante que aquele e-mail existe.
 *
 * Configuração (nenhuma vai para o repositório):
 *   RESEND_API_KEY  chave da conta Resend
 *   MAIL_FROM       remetente, ex.: "Profanus <contato@profanus.com.br>"
 *   MAIL_REPLY_TO   opcional
 */

const ENDPOINT = 'https://api.resend.com/emails';

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface MailResult {
  ok: boolean;
  id?: string;
  error?: string;
}

export function mailConfigured(): boolean {
  return (process.env.RESEND_API_KEY ?? '').trim().length > 0;
}

/** Remetente configurado, ou o de teste do Resend (que só entrega ao dono da conta). */
export function mailFrom(): string {
  const from = (process.env.MAIL_FROM ?? '').trim();
  return from.length > 0 ? from : 'Profanus <onboarding@resend.dev>';
}

export async function sendMail(mail: Mail, timeoutMs = 8000): Promise<MailResult> {
  const key = (process.env.RESEND_API_KEY ?? '').trim();
  if (key.length === 0) return { ok: false, error: 'sem RESEND_API_KEY' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resposta = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: mailFrom(),
        to: [mail.to],
        subject: mail.subject,
        text: mail.text,
        ...(mail.html ? { html: mail.html } : {}),
        ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}),
      }),
      signal: controller.signal,
    });
    const corpo = (await resposta.json().catch(() => ({}))) as { id?: string; message?: string };
    if (!resposta.ok) {
      return { ok: false, error: corpo.message ?? `http ${resposta.status}` };
    }
    return { ok: true, ...(corpo.id ? { id: corpo.id } : {}) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'falha desconhecida' };
  } finally {
    clearTimeout(timer);
  }
}
