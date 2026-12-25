/**
 * GET /api/admin/runs — a fila: runs pending/running, de quem espera há mais
 * tempo para quem acabou de entrar. `orgId` restringe a uma org.
 *
 * Leitura cross-org: só sessão com users.is_admin. As linhas vêm de
 * admin_runs() (SECURITY DEFINER, 0008); esta rota não toca tabela.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ADMIN_PAGE_MAX, adminRuns, decodeCursor, isAdminRequest } from '@/lib/admin';
import { isAdminIpAllowed, resolveAdminClientIp } from '@/lib/admin-ip';
import { apiError, badRequest, forbidden, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

const Query = z.object({
  limit: z.coerce.number().int().min(1).max(ADMIN_PAGE_MAX).default(50),
  orgId: z.string().uuid().optional(),
  cursor: z.string().max(200).optional(),
});

export async function GET(request: Request) {
  if (!isAdminIpAllowed(resolveAdminClientIp(request.headers))) {
    return apiError('not_found', 'Not found', 404);
  }
  let auth: RequestAuth | Response;
  try {
    auth = await requireRequestAuth(request, { scope: 'read' });
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }
  if (auth instanceof Response) return auth;

  if (!(await isAdminRequest(auth))) return forbidden('Forbidden: operador do sistema');

  const params = new URL(request.url).searchParams;
  const q = Query.safeParse({
    limit: params.get('limit') ?? undefined,
    orgId: params.get('orgId') ?? undefined,
    cursor: params.get('cursor') ?? undefined,
  });
  if (!q.success) return badRequest('limit entre 1 e 200; orgId tem de ser uuid');
  const cursor = q.data.cursor ? decodeCursor(q.data.cursor) : null;
  if (q.data.cursor && !cursor) return badRequest('cursor inválido');

  try {
    const page = await adminRuns({ limit: q.data.limit, orgId: q.data.orgId ?? null, cursor });
    return NextResponse.json(page, { headers: NO_STORE });
  } catch {
    return internalError();
  }
}
