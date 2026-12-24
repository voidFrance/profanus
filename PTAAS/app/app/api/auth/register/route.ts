import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { resolveClientIp } from '@/lib/auth';
import { apiError, internalError } from '@/lib/api-error';
import { assertSameOrigin, CsrfError } from '@/lib/csrf';
import {
  CONSENT_FIELD,
  ConsentVersionError,
  currentTerms,
  LEGAL_KINDS,
} from '@/lib/consent';
import { bodyErrorResponse, LIMITS, readJson } from '@/lib/limits';
import { sendMail } from '@/lib/mail';
import { limit, rateLimitExceededResponse } from '@/lib/ratelimit';
import { createPendingRegistration, findUserByEmail } from '@/lib/registration';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
// 10 pedidos por IP por hora: o cadastro também dispara e-mail e escrita.
const REGISTER_WINDOW_SEC = 3600;
const REGISTER_IP_MAX = 10;
// Reenvio do link: o limite por e-mail evita usar o cadastro como bomba de e-mail.
const REGISTER_EMAIL_MAX = 3;

const registerSchema = z.object({
  email: z.string().trim().max(255).email().transform((v) => v.normalize('NFC').toLowerCase()),
  orgName: z.string().trim().min(2).max(100),
  // Versão aceita de cada texto; conferida contra a corrente fora do zod (422).
  acceptedTerms: z.string().max(32).optional(),
  acceptedPrivacy: z.string().max(32).optional(),
});

function consentRefused(err: ConsentVersionError): Response {
  return apiError('validation_failed', err.message, 422, {
    field: err.field,
    expected: err.expected,
  });
}

function baseUrl(): string {
  const url = (process.env.PROFANUS_BASE_URL ?? '').trim();
  return (url.length > 0 ? url : 'https://profanus.com.br').replace(/\/+$/, '');
}

function isUniqueViolation(err: unknown): boolean {
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current !== null && current !== undefined; depth++) {
    if (typeof current === 'object' && 'code' in current) {
      if ((current as { code?: unknown }).code === '23505') return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

/** Resposta única para e-mail novo, pendente ou já cadastrado. */
function accepted(): Response {
  return NextResponse.json({ ok: true }, { status: 202, headers: NO_STORE });
}

async function sendConfirmation(email: string, token: string, ip: string): Promise<void> {
  const link = `${baseUrl()}/api/auth/verify-email?token=${encodeURIComponent(token)}`;
  const text = [
    'Confirme seu e-mail para ativar a organização no Profanus.',
    '',
    `Abra este link em até 24 horas: ${link}`,
    '',
    'Depois da confirmação você define a senha. Se não foi você, ignore este e-mail: nenhuma conta será criada.',
  ].join('\n');
  const envio = await sendMail({ to: email, subject: 'Profanus - confirme seu e-mail', text });
  if (!envio.ok) {
    console.warn(JSON.stringify({ ev: 'register_mail_failed', ip, error: envio.error }));
  }
}

async function sendExistingNotice(email: string, ip: string): Promise<void> {
  const text = [
    'Alguém tentou criar uma organização no Profanus com este e-mail.',
    '',
    `Se foi você, entre em ${baseUrl()}/login ou use a recuperação de senha.`,
    'Se não foi você, ignore este e-mail: nada foi alterado.',
  ].join('\n');
  const envio = await sendMail({ to: email, subject: 'Profanus - tentativa de cadastro', text });
  if (!envio.ok) {
    console.warn(JSON.stringify({ ev: 'register_existing_mail_failed', ip, error: envio.error }));
  }
}

export async function POST(request: Request) {
  try {
    if (!request.headers.has('origin') && !request.headers.has('sec-fetch-site')) {
      throw new CsrfError('Missing origin');
    }
    assertSameOrigin(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  const ip = resolveClientIp(request);
  const ipLimit = await limit(`register:ip:${ip}`, REGISTER_IP_MAX, REGISTER_WINDOW_SEC);
  if (!ipLimit.ok) {
    return rateLimitExceededResponse(ipLimit.resetAt);
  }

  let body: unknown;
  try {
    body = await readJson(request, LIMITS.auth);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return res;
    throw err;
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('validation_failed', 'Validation failed', 400, {
      issues: z.flattenError(parsed.error).fieldErrors,
    });
  }

  const { email, orgName } = parsed.data;
  const versions = { terms: parsed.data.acceptedTerms, privacy: parsed.data.acceptedPrivacy };
  // Antes do Argon2: recusar o aceite não deve custar CPU.
  try {
    for (const kind of LEGAL_KINDS) {
      const current = await currentTerms(kind);
      if (versions[kind] !== current.version) {
        throw new ConsentVersionError(CONSENT_FIELD[kind], current.version);
      }
    }
  } catch (err) {
    if (err instanceof ConsentVersionError) return consentRefused(err);
    return internalError();
  }

  // O balde por e-mail usa hash: o limitador não guarda PII.
  const emailKey = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
  const emailLimit = await limit(
    `register:email:${emailKey}`,
    REGISTER_EMAIL_MAX,
    REGISTER_WINDOW_SEC,
  );
  if (!emailLimit.ok) {
    return rateLimitExceededResponse(emailLimit.resetAt);
  }

  const ua = request.headers.get('user-agent') ?? null;

  try {
    const existing = await findUserByEmail(email);
    if (existing) {
      await sendExistingNotice(email, ip);
      return accepted();
    }

    const { token } = await createPendingRegistration({
      email,
      orgName,
      acceptedTerms: versions.terms as string,
      acceptedPrivacy: versions.privacy as string,
      ip,
      ua,
    });
    await sendConfirmation(email, token, ip);
    return accepted();
  } catch (err) {
    // Duas requisições simultâneas para o mesmo e-mail: uma vence, a outra não
    // pode virar 409/500 e reabrir o oráculo.
    if (isUniqueViolation(err)) return accepted();
    return internalError();
  }
}