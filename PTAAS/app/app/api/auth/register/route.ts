import { buildCsrfCookieOptions, CSRF_COOKIE_NAME, generateCsrfToken } from '@/lib/csrf';
import crypto from 'node:crypto';
import { sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/db/client';
import { orgs, users } from '@/db/schema';
import {
  buildSessionCookieOptions,
  createSession,
  hashPassword,
  resolveClientIp,
  SESSION_COOKIE_NAME,
} from '@/lib/auth';
import { apiError, conflict, internalError } from '@/lib/api-error';
import { assertSameOrigin, CsrfError } from '@/lib/csrf';
import {
  CONSENT_FIELD,
  ConsentVersionError,
  currentTerms,
  LEGAL_KINDS,
  recordConsents,
} from '@/lib/consent';
import { ensureWallet } from '@/lib/credits';
import { limit, rateLimitExceededResponse } from '@/lib/ratelimit';
import { bodyErrorResponse, LIMITS, readJson } from '@/lib/limits';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
// 10 orgs por IP por hora: Argon2 custa ~25 ms de CPU por registo (DoS barato sem isto).
const REGISTER_WINDOW_SEC = 3600;
const REGISTER_IP_MAX = 10;

const registerSchema = z.object({
  email: z.string().trim().max(255).email().transform((v) => v.normalize('NFC').toLowerCase()),
  password: z
    .string()
    .min(12, 'Password must be at least 12 characters')
    .max(128)
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
      'Password must contain lowercase, uppercase, and a digit',
    ),
  orgName: z.string().trim().min(2).max(100),
  // Versão aceita de cada texto; conferida contra a corrente fora do zod (422).
  acceptedTerms: z.string().max(32).optional(),
  acceptedPrivacy: z.string().max(32).optional(),
});

function consentRefused(err: ConsentVersionError): Response {
  return apiError('validation_failed', err.message, 422, {
    field: err.field,
    expected: err.expected,
  });
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'org'}-${suffix}`;
}

function isUniqueViolation(err: unknown): boolean {
  // Drizzle/pg podem embrulhar o erro original (DrizzleQueryError) — segue a cadeia de cause.
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current !== null && current !== undefined; depth++) {
    if (typeof current === 'object' && 'code' in current) {
      if ((current as { code?: unknown }).code === '23505') return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

export async function POST(request: Request) {
  if (request.headers.has('origin') || request.headers.has('sec-fetch-site')) {
    try {
      assertSameOrigin(request);
    } catch (err) {
      if (err instanceof CsrfError) {
        return apiError('forbidden', err.message, 403);
      }
      throw err;
    }
  }

  const ip = resolveClientIp(request);
  const ipLimit = await limit(`register:ip:${ip}`, REGISTER_IP_MAX, REGISTER_WINDOW_SEC);
  if (!ipLimit.ok) {
    return rateLimitExceededResponse(ipLimit.resetAt);
  }

  let body: unknown;
  try {
    body = await readJson(request, LIMITS.auth);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return res;
    throw err;
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('validation_failed', 'Validation failed', 400, {
      issues: z.flattenError(parsed.error).fieldErrors,
    });
  }

  const { email, password, orgName } = parsed.data;
  const versions = { terms: parsed.data.acceptedTerms, privacy: parsed.data.acceptedPrivacy };
  // Antes do Argon2: recusar o aceite não deve custar CPU.
  try {
    for (const kind of LEGAL_KINDS) {
      const current = await currentTerms(kind);
      if (versions[kind] !== current.version) {
        throw new ConsentVersionError(CONSENT_FIELD[kind], current.version);
      }
    }
  } catch (err) {
    if (err instanceof ConsentVersionError) return consentRefused(err);
    return internalError();
  }
  const passwordHash = await hashPassword(password);
  const ua = request.headers.get('user-agent') ?? null;

  try {
    const result = await db.transaction(async (tx) => {
      const [org] = await tx
        .insert(orgs)
        .values({
          name: orgName,
          slug: slugify(orgName),
        })
        .returning({
          id: orgs.id,
          name: orgs.name,
          slug: orgs.slug,
        });

      if (!org) {
        throw new Error('Failed to create organization');
      }

      // Scope app.org_id locally so INSERT into users satisfies FORCE ROW LEVEL SECURITY
      await tx.execute(sql`SELECT set_config('app.org_id', ${org.id}, true)`);

      // Carteira com saldo 0, sem crédito inicial: todo crédito entra por ajuste admin.
      await ensureWallet(tx, org.id);

      const [user] = await tx
        .insert(users)
        .values({
          orgId: org.id,
          email,
          passwordHash,
          role: 'owner',
        })
        .returning({
          id: users.id,
          email: users.email,
          role: users.role,
          orgId: users.orgId,
        });

      if (!user) {
        throw new Error('Failed to create user');
      }

      await recordConsents(tx, { userId: user.id, orgId: org.id, ip, ua, versions });

      const session = await createSession(user.id, { ip, ua }, tx);
      return { org, user, session };
    });

    const response = NextResponse.json(
      {
        user: {
          id: result.user.id,
          email: result.user.email,
          role: result.user.role,
          orgId: result.user.orgId,
        },
        org: {
          id: result.org.id,
          name: result.org.name,
          slug: result.org.slug,
        },
      },
      { status: 201, headers: NO_STORE },
    );

    response.cookies.set(
      SESSION_COOKIE_NAME,
      result.session.token,
      buildSessionCookieOptions(result.session.expiresAt),
    );
    // Double-submit: o cliente lê este cookie e repete no header x-csrf-token.
    response.cookies.set(CSRF_COOKIE_NAME, generateCsrfToken(), buildCsrfCookieOptions());

    return response;
  } catch (err) {
    if (isUniqueViolation(err)) {
      return conflict('Email already registered');
    }
    // Versão nova publicada entre a conferência e a gravação.
    if (err instanceof ConsentVersionError) return consentRefused(err);
    return internalError();
  }
}
