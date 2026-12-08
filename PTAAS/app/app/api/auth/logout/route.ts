import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import {
  buildSessionCookieOptions,
  revokeAllSessionsForToken,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { apiError, internalError } from '@/lib/api-error';
import {
  buildCsrfCookieOptions,
  CSRF_COOKIE_NAME,
  CsrfError,
  requireCsrf,
} from '@/lib/csrf';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

function readSessionCookieFallback(cookieHeader: string | null): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() !== SESSION_COOKIE_NAME) continue;
    try {
      return decodeURIComponent(part.slice(idx + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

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
    let token: string | undefined;
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    } catch {
      token = readSessionCookieFallback(request.headers.get('cookie'));
    }

    if (token) {
      await revokeAllSessionsForToken(token);
    }

    const response = NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE });
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      ...buildSessionCookieOptions(new Date(0)),
      maxAge: 0,
    });
    response.cookies.set(CSRF_COOKIE_NAME, '', {
      ...buildCsrfCookieOptions(),
      expires: new Date(0),
      maxAge: 0,
    });

    return response;
  } catch {
    return internalError();
  }
}
