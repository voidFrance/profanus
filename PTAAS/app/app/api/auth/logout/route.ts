import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  revokeAllSessionsForToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { apiError, internalError } from '@/lib/api-error';
import { CsrfError, requireCsrf } from '@/lib/csrf';

export async function POST(request: Request) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    if (token) {
      await revokeAllSessionsForToken(token);
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...buildSessionCookieOptions(new Date(0)),
      maxAge: 0,
    });

    return response;
  } catch {
    return internalError();
  }
}
