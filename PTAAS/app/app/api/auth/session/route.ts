import { NextResponse } from 'next/server';
import { internalError, unauthorized } from '@/lib/api-error';
import { getSession } from '@/lib/auth';

// Sessão nunca é cacheável: um proxy a guardar isto entrega a conta de um a outro.
export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return unauthorized();
    }

    return NextResponse.json(
      {
        user: {
          id: session.userId,
          email: session.email,
          role: session.role,
          orgId: session.orgId,
        },
        org: {
          id: session.orgId,
          name: session.orgName,
          slug: session.orgSlug,
        },
      },
      { status: 200, headers: NO_STORE },
    );
  } catch {
    return internalError();
  }
}
