/**
 * Cliente das rotas de auth. Toda a UI fala JSON com o envelope `{ code, message }`
 * de `lib/api-error.ts`; aqui traduz-se o código para texto pt-BR seco.
 */

export interface AuthFailureBody {
  code?: string;
  message?: string;
  issues?: Record<string, string[] | undefined>;
}

export interface AuthResult {
  ok: boolean;
  status: number;
  body: AuthFailureBody | null;
}

const MESSAGES: Record<string, string> = {
  unauthorized: 'Email ou palavra-passe incorretos.',
  forbidden: 'Pedido bloqueado. Recarregue a página e tente de novo.',
  rate_limited: 'Demasiadas tentativas. Aguarde um minuto e tente de novo.',
  validation_failed: 'Dados inválidos. Verifique os campos.',
  conflict: 'Este email já está registado.',
  bad_request: 'Dados inválidos. Verifique os campos.',
  invalid_json: 'Dados inválidos. Verifique os campos.',
  payload_too_large: 'Pedido demasiado grande.',
  unsupported_media_type: 'Formato de pedido inválido.',
  internal_error: 'Falha temporária no servidor. Tente de novo.',
};

/** Código do envelope → frase pt-BR. Nunca mostra a mensagem em inglês da API. */
export function authErrorMessage(status: number, body: AuthFailureBody | null): string {
  const mapped = body?.code ? MESSAGES[body.code] : undefined;
  if (mapped) return mapped;
  if (status === 401) return 'Email ou palavra-passe incorretos.';
  if (status === 403) return 'Pedido bloqueado. Recarregue a página e tente de novo.';
  if (status === 409) return 'Este email já está registado.';
  if (status === 429) return 'Demasiadas tentativas. Aguarde um minuto e tente de novo.';
  if (status >= 500) return 'Falha temporária no servidor. Tente de novo.';
  return 'Não foi possível concluir o pedido. Tente de novo.';
}

/** POST same-origin com JSON; devolve sempre um envelope, nunca lança por erro HTTP. */
export async function postJson(path: string, payload: unknown): Promise<AuthResult> {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    credentials: 'same-origin',
  });

  let body: AuthFailureBody | null = null;
  try {
    const parsed: unknown = await response.json();
    if (parsed !== null && typeof parsed === 'object') {
      body = parsed as AuthFailureBody;
    }
  } catch {
    body = null;
  }

  return { ok: response.ok, status: response.status, body };
}

/** Só aceita caminhos internos; evita `//host`, `/\host` e voltas para a própria auth. */
export function safeNextPath(raw: string | null): string {
  if (!raw) return '/dashboard';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/dashboard';
  if (/[\u0000-\u001f\u007f]/.test(raw)) return '/dashboard';
  if (raw.startsWith('/api/')) return '/dashboard';
  if (raw === '/login' || raw.startsWith('/login?') || raw === '/registro' || raw.startsWith('/registro?')) {
    return '/dashboard';
  }
  return raw;
}
