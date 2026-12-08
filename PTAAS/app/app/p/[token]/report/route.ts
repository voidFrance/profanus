import { verifyPortalToken } from '@/lib/portal-token';
import { reportFilename } from '@/lib/operator/deliver';
import { getPortalReport, getPortalRevokedBefore } from '@/lib/queries/portal';
import { isUuid } from '@/lib/queries/shared';

const HEADERS = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

function notFound(): Response {
  return new Response('Not found', {
    status: 404,
    headers: { ...HEADERS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

/** Download do `.md` selado (exatamente o que foi entregue, front-matter incluído). */
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;
  const auth = await verifyPortalToken(token, { revokedBefore: getPortalRevokedBefore });
  // Uma só resposta para token inválido, expirado, revogado ou run alheio: não há oráculo.
  if (!auth.ok) return notFound();

  const runId = new URL(request.url).searchParams.get('run') ?? '';
  if (!isUuid(runId)) return notFound();

  try {
    const report = await getPortalReport(auth.orgId, runId);
    if (!report) return notFound();
    return new Response(report.markdown, {
      status: 200,
      headers: {
        ...HEADERS,
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${reportFilename(runId, report.createdAt)}"`,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response('Internal server error', { status: 500, headers: HEADERS });
  }
}
