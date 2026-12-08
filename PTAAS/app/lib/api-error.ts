/**
 * Erros uniformes da API: todos os handlers devolvem `{ code, message }` (mais campos
 * específicos quando fazem falta, e.g. `field`/`issues` de validação). Nunca ecoam o valor
 * recebido.
 */

export type ApiErrorCode =
  | 'bad_request'
  | 'validation_failed'
  | 'invalid_json'
  | 'payload_too_large'
  | 'unsupported_media_type'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'insufficient_credits'
  | 'rate_limited'
  | 'idempotency_conflict'
  | 'consent_required'
  | 'ownership_unproven'
  | 'authorization_missing'
  | 'authorization_expired'
  | 'service_unavailable'
  | 'bad_gateway'
  | 'internal_error';

export const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const;

export interface ApiErrorBody {
  code: ApiErrorCode;
  message: string;
  [extra: string]: unknown;
}

export function apiError(
  code: ApiErrorCode,
  message: string,
  status: number,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return Response.json(
    { code, message, ...extra } satisfies ApiErrorBody,
    { status, headers: { ...NO_STORE_HEADERS, ...headers } },
  );
}

export function unauthorized(message = 'Unauthorized'): Response {
  return apiError('unauthorized', message, 401);
}

export function forbidden(message = 'Forbidden'): Response {
  return apiError('forbidden', message, 403);
}

export function notFound(message = 'Not found'): Response {
  return apiError('not_found', message, 404);
}

export function conflict(message = 'Conflict'): Response {
  return apiError('conflict', message, 409);
}

export function badRequest(message = 'Bad request'): Response {
  return apiError('bad_request', message, 400);
}

export function internalError(): Response {
  return apiError('internal_error', 'Internal server error', 500);
}
