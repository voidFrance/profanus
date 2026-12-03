/**
 * E-mail de entrega: um único template ("seu relatório está pronto"), com o link do
 * portal e o `.md` selado em anexo. Envio pela HTTP API do Resend com `fetch` nativo
 * (sem SDK). Nunca atira: o resultado diz se saiu, e a entrega decide o que gravar.
 */

export const RESEND_ENDPOINT = 'https://api.resend.com/emails';
const DEFAULT_FROM = 'Profanus <onboarding@resend.dev>';
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_ERROR_CHARS = 500;

export interface ReportEmail {
  to: string;
  portalUrl: string;
  runId: string;
  sha256: string;
  assetValue: string;
  attachment: { filename: string; content: string };
}

export type MailResult = { ok: true; providerId: string | null } | { ok: false; error: string };

export type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export interface MailerOptions {
  apiKey?: string | undefined;
  from?: string | undefined;
  fetchImpl?: FetchLike | undefined;
  timeoutMs?: number | undefined;
}

export type Mailer = (message: ReportEmail) => Promise<MailResult>;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderReportEmail(message: ReportEmail): { subject: string; text: string; html: string } {
  const asset = message.assetValue.replace(/[\r\n]+/g, ' ').slice(0, 200);
  const subject = `Seu relatório está pronto — ${asset}`;
  const text = [
    'Seu relatório está pronto.',
    '',
    `Alvo: ${asset}`,
    `Run: ${message.runId}`,
    `SHA-256 do relatório: ${message.sha256}`,
    '',
    'Achados, evidência e download do .md:',
    message.portalUrl,
    '',
    'O link é pessoal e vale 30 dias. Não o encaminhe.',
    'O .md segue em anexo; o front-matter traz o run_id e o hash para verificar a integridade.',
    '',
    '— Profanus',
  ].join('\n');
  const html = [
    '<!doctype html><html lang="pt-BR"><body style="margin:0;padding:24px;background:#060607;color:#ece4e1;font-family:ui-monospace,Menlo,monospace;font-size:14px;line-height:1.6">',
    '<p style="margin:0 0 16px">Seu relatório está pronto.</p>',
    `<p style="margin:0 0 16px;color:#9c8a86">Alvo: ${escapeHtml(asset)}<br>Run: ${escapeHtml(message.runId)}<br>SHA-256: ${escapeHtml(message.sha256)}</p>`,
    `<p style="margin:0 0 16px"><a href="${escapeHtml(message.portalUrl)}" style="color:#ff7a45">Abrir relatório</a></p>`,
    '<p style="margin:0;color:#9c8a86">O link é pessoal e vale 30 dias. O .md segue em anexo; o front-matter traz o run_id e o hash.</p>',
    '</body></html>',
  ].join('');
  return { subject, text, html };
}

/** Tira o link (credencial) de qualquer texto de erro antes de o devolver/gravar. */
function scrub(error: string, message: ReportEmail): string {
  const token = message.portalUrl.split('/p/')[1] ?? '';
  let out = error.split(message.portalUrl).join('[portal]');
  if (token.length > 0) out = out.split(token).join('[token]');
  return out.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, MAX_ERROR_CHARS);
}

export async function sendReportEmail(message: ReportEmail, options: MailerOptions = {}): Promise<MailResult> {
  const apiKey = options.apiKey ?? process.env.RESEND_API_KEY ?? '';
  if (apiKey.trim() === '') return { ok: false, error: 'RESEND_API_KEY não configurada' };

  const from =
    options.from ??
    (process.env.MAIL_FROM?.trim() || process.env.PROFANUS_MAIL_FROM?.trim() || DEFAULT_FROM);
  const doFetch: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));
  const { subject, text, html } = renderReportEmail(message);

  const payload = {
    from,
    to: [message.to],
    subject,
    text,
    html,
    ...(process.env.MAIL_REPLY_TO ? { reply_to: process.env.MAIL_REPLY_TO } : {}),
    attachments: [
      {
        filename: message.attachment.filename,
        content: Buffer.from(message.attachment.content, 'utf8').toString('base64'),
      },
    ],
  };

  try {
    const res = await doFetch(RESEND_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
    });
    const raw = await res.text().catch(() => '');
    if (!res.ok) {
      let detail = raw;
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && 'message' in parsed) {
          const msg = (parsed as { message: unknown }).message;
          if (typeof msg === 'string') detail = msg;
        }
      } catch {
        // corpo não-JSON: fica o texto cru, cortado
      }
      return { ok: false, error: scrub(`Resend HTTP ${res.status}: ${detail.slice(0, 300)}`, message) };
    }
    let providerId: string | null = null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && 'id' in parsed) {
        const id = (parsed as { id: unknown }).id;
        if (typeof id === 'string') providerId = id.slice(0, 128);
      }
    } catch {
      // 2xx sem JSON: enviado, sem id
    }
    return { ok: true, providerId };
  } catch (err) {
    const reason = err instanceof Error ? `${err.name}: ${err.message}` : 'erro desconhecido';
    return { ok: false, error: scrub(`Falha de rede no envio: ${reason}`, message) };
  }
}

export function createResendMailer(options: MailerOptions = {}): Mailer {
  return (message) => sendReportEmail(message, options);
}
