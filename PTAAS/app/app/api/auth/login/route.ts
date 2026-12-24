import { buildCsrfCookieOptions, CSRF_COOKIE_NAME, generateCsrfToken } from '@/lib/csrf';
import { revokeOtherSessions } from '@/lib/auth';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db/client';
import { orgs, users } from '@/db/schema';
import {
  buildSessionCookieOptions,
  resolveClientIp,
  rotateSession,
  SESSION_COOKIE_NAME,
  verifyPassword,
} from '@/lib/auth';
import { apiError, internalError, unauthorized } from '@/lib/api-error';
import { assertSameOrigin, CsrfError } from '@/lib/csrf';
import {
  checkLoginLockout,
  clearLoginFailures,
  limitLoginEmail,
  limitLoginIp,
  rateLimitExceededResponse,
  recordLoginFailure,
} from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
import { parseBodyLimited } from '@/lib/validate';
import { LIMITS } from '@/lib/limits';

const loginSchema = z.object({
  email: z.string().trim().max(255).email().transform((v) => v.normalize('NFC').toLowerCase()),
  password: z.string().min(1).max(128),
});

// Precomputed Argon2id dummy hash (m=19456,t=2,p=1) to equalize timing on unknown email
const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export async function POST(request: Request) {
  try {
    if (!request.headers.has('origin') && !request.headers.has('sec-fetch-site')) {
      throw new CsrfError('Missing origin');
    }
    assertSameOrigin(request);
  } catch (err) {
    if (err instanceof CsrfError) {
      return apiError('forbidden', err.message, 403);
    }
    throw err;
  }

  const clientIp = resolveClientIp(request);
  const ipRateLimit = await limitLoginIp(clientIp);
  if (!ipRateLimit.ok) {
    return rateLimitExceededResponse(ipRateLimit.resetAt);
  }

  const parsed = await parseBodyLimited(request, loginSchema, LIMITS.auth);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { email, password } = parsed.data;
  const lockout = await checkLoginLockout(email);
  if (!lockout.ok) {
    return rateLimitExceededResponse(lockout.resetAt);
  }

  const emailRateLimit = await limitLoginEmail(email);
  if (!emailRateLimit.ok) {
    return rateLimitExceededResponse(emailRateLimit.resetAt);
  }

  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
        orgId: users.orgId,
        passwordHash: users.passwordHash,
        orgName: orgs.name,
        orgSlug: orgs.slug,
      })
      .from(users)
      .innerJoin(orgs, eq(users.orgId, orgs.id))
      .where(eq(users.email, email.toLowerCase()))
      .limit(1);

    const user = rows[0];
    if (!user) {
      await verifyPassword(DUMMY_ARGON2_HASH, password);
      await recordLoginFailure(email);
      return unauthorized('Invalid credentials');
    }

    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      await recordLoginFailure(email);
      return unauthorized('Invalid credentials');
    }

    await clearLoginFailures(email);

    const ip = clientIp === 'unknown' ? null : clientIp;
    const ua = request.headers.get('user-agent') ?? null;
    const cookieStore = await cookies();
    const previousToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

    const session = await rotateSession(previousToken, user.id, { ip, ua });
    // Uma sessão viva por usuário: a anterior morre aqui, mesmo que não seja o cookie.
    await revokeOtherSessions(user.id, session.token);

    const response = NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
          orgId: user.orgId,
        },
        org: {
          id: user.orgId,
          name: user.orgName,
          slug: user.orgSlug,
        },
      },
      { status: 200, headers: NO_STORE },
    );

    response.cookies.set(
      SESSION_COOKIE_NAME,
      session.token,
      buildSessionCookieOptions(session.expiresAt),
    );
    // Double-submit: o cliente lê este cookie e repete no header x-csrf-token.
    response.cookies.set(CSRF_COOKIE_NAME, generateCsrfToken(), buildCsrfCookieOptions());

    return response;
  } catch {
    return internalError();
  }
}
