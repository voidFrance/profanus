/**
 * GET /api/admin/overview — o agregado que o painel mostra no topo.
 *
 * Leitura cross-org: só quem tem users.is_admin. Nenhuma tabela é aberta aqui —
 * a visão vem de admin_overview() (SECURITY DEFINER, 0007), e a sessão decide
 * quem pode chamá-la.
 */
import { NextResponse } from 'next/server';
import { adminOverview, isAdminRequest } from '@/lib/admin';
import { isAdminIpAllowed, resolveAdminClientIp } from '@/lib/admin-ip';
import { apiError, forbidden, internalError, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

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

  try {
    return NextResponse.json(await adminOverview(), { headers: NO_STORE });
  } catch {
    return internalError();
  }
}
