/**
 * GET /api/admin/orgs/[id] — ficha CRM completa de uma organização.
 *
 * Só sessão com users.is_admin. A leitura corre dentro de withTenant(orgId),
 * preservando RLS FORCE e sem precisar de migration ou função nova.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { adminOrgDetail, isAdminRequest } from '@/lib/admin';
import { apiError, badRequest, forbidden, internalError, notFound, unauthorized } from '@/lib/api-error';
import {
  ForbiddenError,
  requireRequestAuth,
  UnauthorizedError,
  type RequestAuth,
} from '@/lib/auth';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const OrgIdSchema = z.string().uuid();

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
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

  const { id } = await context.params;
  const parsed = OrgIdSchema.safeParse(id);
  if (!parsed.success) return badRequest('id da organização inválido (UUID esperado)');

  try {
    const detail = await adminOrgDetail(parsed.data);
    if (!detail) return notFound('organização não encontrada');
    return NextResponse.json(detail, { headers: NO_STORE });
  } catch {
    return internalError();
  }
}
