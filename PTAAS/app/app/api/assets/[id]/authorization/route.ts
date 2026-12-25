import { and, eq, isNull } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withTenant } from '@/db/client';
import { assets, authorizations, users } from '@/db/schema';
import { apiError, internalError, notFound, unauthorized } from '@/lib/api-error';
import { append } from '@/lib/audit';
import { requireRequestAuth, UnauthorizedError } from '@/lib/auth';
import { resolveClientIpWithSource } from '@/lib/client-ip';
import { AuthorizationGateError } from '@/lib/authorization';
import { loadLetterFields, renderLetterContent, resolveLetterVersion } from '@/lib/authorization-letter';
import { currentTerms, hasCurrentConsent, sha256Hex } from '@/lib/consent';
import { CsrfError, requireCsrf } from '@/lib/csrf';
import { bodyErrorResponse, LIMITS, readJson } from '@/lib/limits';
import { limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';
import { parseParams } from '@/lib/validate';
import {
  isAttackClassToken,
  isHttpMethodToken,
  normalizeMethodOrClass,
} from '@/lib/attack-classes';

const paramsSchema = z.object({ id: z.string().uuid() });

const MAX_WINDOW_MS = 366 * 24 * 60 * 60 * 1000;

const PRINTABLE_ASCII = /^[\x20-\x7e]+$/;

const declareSchema = z.object({
  // Conferido fora do zod: a ausência é 409 authorization_missing, não 400.
  declaredPowers: z.boolean().optional(),
  notifiedProvider: z.boolean(),
  methods: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(PRINTABLE_ASCII, 'ASCII apenas')
        .refine(
          (val) => isHttpMethodToken(val) || isAttackClassToken(val),
          'Verbo HTTP ou classe de ataque desconhecida',
        ),
    )
    .min(1)
    .max(40),
  maxRps: z.number().int().min(1).max(100),
  windowFrom: z.iso.datetime({ offset: true }),
  windowTo: z.iso.datetime({ offset: true }),
  exclusions: z.array(z.string().trim().min(1).max(255).regex(PRINTABLE_ASCII, 'ASCII apenas')).max(100).default([]),
});

class NotFound extends Error {}

/** Placeholder do pdf_sha256 até a carta ser gerada a partir da linha gravada. */
const PENDING_SHA = '0'.repeat(64);

/**
 * Declaração de autorização do alvo (T5). Substitui o self-service: quem tem
 * poderes declara escopo e janela, com o aceite dos Termos correntes. Declarar
 * de novo revoga a vigente e grava outra — o histórico fica para os runs que
 * apontam para a anterior.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  let userId: string;
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request);
    if (auth.via !== 'session') {
      return apiError('forbidden', 'Declarar autorização exige sessão de usuário', 403);
    }
    userId = auth.userId;
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    throw err;
  }

  const resolvedIp = resolveClientIpWithSource(request);
  const ip = resolvedIp.ip ?? 'unknown';
  const rl = await limitIpAndUser({
    scope: 'assets:authorization',
    ip,
    userId,
    userMax: 30,
    ipMax: 60,
    windowSec: 3600,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const params = await parseParams(context.params, paramsSchema);
  if (!params.ok) return params.response;
  const assetId = params.data.id;

  let body: unknown;
  try {
    body = await readJson(request, LIMITS.assets);
  } catch (err) {
    const res = bodyErrorResponse(err);
    if (res) return res;
    throw err;
  }
  const parsed = declareSchema.safeParse(body);
  if (!parsed.success) {
    return apiError('validation_failed', 'Validation failed', 400, {
      issues: z.flattenError(parsed.error).fieldErrors,
    });
  }
  const input = parsed.data;
  if (input.declaredPowers !== true) {
    return apiError(
      'authorization_missing',
      'Declare que tem poderes para autorizar o teste deste alvo',
      409,
      { field: 'declaredPowers' },
    );
  }

  const now = new Date();
  const windowFrom = new Date(input.windowFrom);
  const windowTo = new Date(input.windowTo);
  const windowIssue =
    windowTo.getTime() <= windowFrom.getTime()
      ? 'windowTo tem de ser posterior a windowFrom'
      : windowTo.getTime() <= now.getTime()
        ? 'windowTo já passou'
        : windowTo.getTime() - windowFrom.getTime() > MAX_WINDOW_MS
          ? 'A janela não pode passar de 366 dias'
          : null;
  if (windowIssue) {
    return apiError('validation_failed', windowIssue, 400, { field: 'windowTo' });
  }

  const ua = request.headers.get('user-agent')?.slice(0, 512) ?? null;
  try {
    const result = await withTenant(orgId, async (tx) => {
      // Trava o ativo: duas declarações simultâneas não deixam duas vigentes.
      const [asset] = await tx
        .select({
          id: assets.id,
          verifiedAt: assets.verifiedAt,
          verificationExpiresAt: assets.verificationExpiresAt,
        })
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
        .for('update')
        .limit(1);
      if (!asset) throw new NotFound();

      if (!(await hasCurrentConsent(tx, userId))) {
        throw new AuthorizationGateError(
          'consent_required',
          'Aceite a versão corrente dos Termos e da Política de Privacidade',
          { acceptAt: '/termos' },
        );
      }
      if (
        asset.verifiedAt === null ||
        asset.verificationExpiresAt === null ||
        asset.verificationExpiresAt.getTime() <= now.getTime()
      ) {
        throw new AuthorizationGateError('ownership_unproven', 'Posse do ativo não comprovada');
      }

      const [user] = await tx
        .select({ email: users.email, role: users.role })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!user) throw new Error('usuário da sessão não encontrado');
      const terms = await currentTerms('terms', tx);

      const revoked = await tx
        .update(authorizations)
        .set({ revokedAt: now })
        .where(and(eq(authorizations.assetId, assetId), isNull(authorizations.revokedAt)))
        .returning({ id: authorizations.id });

      const normalizedMethods = [
        ...new Set(input.methods.map(normalizeMethodOrClass).filter(Boolean)),
      ].sort();
      const normalizedExclusions = [
        ...new Set(input.exclusions.map((item) => item.trim()).filter(Boolean)),
      ].sort();

      const [row] = await tx
        .insert(authorizations)
        .values({
          orgId,
          assetId,
          signedByName: user.email,
          signedByRole: user.role,
          signedByDoc: null,
          signedByEmail: user.email,
          pdfSha256: PENDING_SHA,
          windowFrom,
          windowTo,
          maxRps: input.maxRps,
          methods: normalizedMethods,
          exclusions: normalizedExclusions,
          termsVersion: terms.version,
          letterVersion: await resolveLetterVersion(terms.version),
          acceptedAt: now,
          acceptedIp: resolvedIp.ip,
          acceptedIpSource: resolvedIp.source,
          acceptedUa: ua,
          declaredPowers: true,
          notifiedProvider: input.notifiedProvider,
        })
        .returning({ id: authorizations.id });
      if (!row) throw new Error('autorização não gravada');

      // A carta sai da linha como o banco a guardou (inet, timestamptz).
      const fields = await loadLetterFields(tx, row.id);
      if (!fields) throw new Error('autorização recém-gravada sem campos da carta');
      const content = await renderLetterContent(fields);
      const contentSha256 = sha256Hex(content);
      await tx
        .update(authorizations)
        .set({ pdfSha256: contentSha256 })
        .where(eq(authorizations.id, row.id));

      await append(
        {
          orgId,
          actorId: userId,
          action: 'authorization.declared',
          payload: {
            assetId,
            authorizationId: row.id,
            termsVersion: terms.version,
            letterSha256: contentSha256,
            acceptedIp: resolvedIp.ip,
            acceptedIpSource: resolvedIp.source,
            revoked: revoked.map((r) => r.id),
          },
        },
        tx,
      );
      return { id: row.id, fields, contentSha256, revoked: revoked.map((r) => r.id) };
    });

    return NextResponse.json(
      {
        authorization: {
          id: result.id,
          assetId,
          termsVersion: result.fields.termsVersion,
          acceptedAt: result.fields.acceptedAt.toISOString(),
          windowFrom: result.fields.windowFrom.toISOString(),
          windowTo: result.fields.windowTo.toISOString(),
          methods: result.fields.methods,
          maxRps: result.fields.maxRps,
          exclusions: result.fields.exclusions,
          notifiedProvider: result.fields.notifiedProvider,
          acceptedIp: resolvedIp.ip,
          acceptedIpSource: resolvedIp.source,
          letterSha256: result.contentSha256,
        },
        revoked: result.revoked,
        letterUrl: `/api/assets/${assetId}/authorization-letter`,
      },
      { status: 201, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof NotFound) return notFound('Asset not found');
    if (err instanceof AuthorizationGateError) {
      return apiError(err.code, err.message, 409, err.detail);
    }
    return internalError();
  }
}

/**
 * Revoga a autorização vigente do ativo. O histórico fica (os runs que apontam
 * para uma autorização antiga continuam explicáveis); o que cessa é o direito de
 * disparar a partir de agora. Sem este handler a rota respondia 405 e o cliente
 * não tinha como retirar a autorização que deu (E2E-03).
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  const params = await parseParams(context.params, paramsSchema);
  if (!params.ok) return params.response;
  const assetId = params.data.id;

  let userId: string;
  let orgId: string;
  try {
    const auth = await requireRequestAuth(request);
    if (auth.via !== 'session') {
      return apiError('forbidden', 'Revogar autorização exige sessão de usuário', 403);
    }
    userId = auth.userId;
    orgId = auth.orgId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    throw err;
  }

  try {
    const revoked = await withTenant(orgId, async (tx) => {
      const [asset] = await tx
        .select({ id: assets.id })
        .from(assets)
        .where(and(eq(assets.id, assetId), eq(assets.orgId, orgId)))
        .limit(1);
      if (!asset) throw new NotFound();

      const rows = await tx
        .update(authorizations)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(authorizations.assetId, assetId),
            eq(authorizations.orgId, orgId),
            isNull(authorizations.revokedAt),
          ),
        )
        .returning({ id: authorizations.id });

      await append(
        {
          orgId,
          actorId: userId,
          action: 'authorization.revoked',
          payload: { assetId, revoked: rows.length },
        },
        tx,
      );
      return rows.length;
    });

    return NextResponse.json(
      { ok: true, revoked },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof NotFound) return notFound('Asset not found');
    return internalError();
  }
}
