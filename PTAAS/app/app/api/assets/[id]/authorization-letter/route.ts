import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { authorizations } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { ForbiddenError, requireRequestAuth, UnauthorizedError } from '@/lib/auth';
import {
  letterTitle,
  loadLetterFields,
  renderLetterContent,
  wrapLetter,
} from '@/lib/authorization-letter';
import { parseParams } from '@/lib/validate';

const paramsSchema = z.object({ id: z.string().uuid() });

/**
 * Carta da autorização vigente do ativo, pronta para imprimir (T7). HTML puro:
 * o navegador salva como PDF. Se o texto renderizado não bater com o hash
 * gravado na declaração, a carta não é servida.
 */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request, { scope: 'read' });
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    if (err instanceof ForbiddenError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const params = await parseParams(context.params, paramsSchema);
  if (!params.ok) return params.response;
  const assetId = params.data.id;

  try {
    const letter = await withTenant(orgId, async (tx) => {
      const [row] = await tx
        .select({ id: authorizations.id, pdfSha256: authorizations.pdfSha256 })
        .from(authorizations)
        .where(
          and(
            eq(authorizations.assetId, assetId),
            isNull(authorizations.revokedAt),
            isNotNull(authorizations.termsVersion),
          ),
        )
        .orderBy(desc(authorizations.acceptedAt))
        .limit(1);
      if (!row) return null;
      const fields = await loadLetterFields(tx, row.id);
      if (!fields) return null;
      const content = await renderLetterContent(fields);
      const wrapped = wrapLetter(content, letterTitle(fields));
      if (wrapped.contentSha256 !== row.pdfSha256) {
        throw new Error(`carta ${row.id}: conteúdo diverge do hash gravado`);
      }
      return wrapped.html;
    });
    if (letter === null) return notFound('Nenhuma autorização declarada para este ativo');
    return new Response(letter, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      },
    });
  } catch {
    return internalError();
  }
}
