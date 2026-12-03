/**
 * Aceite dos Termos e da Privacidade (0009).
 *
 * A versão corrente é a de publicação mais recente em terms_versions; o texto
 * é content/legal/<kind>-<versão>.md e só é servido se o sha256 do arquivo for
 * o publicado. O aceite é só-acréscimo e idempotente por (usuário, kind, versão).
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import path from 'node:path';
import { and, desc, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db, type DbTransaction } from '../db/client.ts';
import { authorizations, consents, termsVersions } from '../db/schema.ts';

export const LEGAL_KINDS = ['terms', 'privacy'] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** Campo do corpo de cadastro/aceite que carrega a versão de cada kind. */
export const CONSENT_FIELD: Record<LegalKind, 'acceptedTerms' | 'acceptedPrivacy'> = {
  terms: 'acceptedTerms',
  privacy: 'acceptedPrivacy',
};

export interface TermsVersion {
  version: string;
  kind: LegalKind;
  bodySha256: string;
  publishedAt: Date;
}

type Executor = typeof db | DbTransaction;

export async function currentTerms(kind: LegalKind, executor: Executor = db): Promise<TermsVersion> {
  const [row] = await executor
    .select()
    .from(termsVersions)
    .where(and(eq(termsVersions.kind, kind), lte(termsVersions.publishedAt, sql`now()`)))
    .orderBy(desc(termsVersions.publishedAt), desc(termsVersions.version))
    .limit(1);
  if (!row) throw new Error(`nenhuma versão publicada de ${kind}`);
  return { ...row, kind };
}

export function legalFilePath(kind: LegalKind, version: string): string {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(version)) throw new Error('versão inválida');
  return path.join(process.cwd(), 'content', 'legal', `${kind}-${version}.md`);
}

export function sha256Hex(body: string | Buffer): string {
  return createHash('sha256').update(body).digest('hex');
}

/** O texto corrente, ou erro se o arquivo divergir do hash publicado. */
export async function legalDocument(kind: LegalKind): Promise<TermsVersion & { body: string }> {
  const current = await currentTerms(kind);
  const raw = await readFile(legalFilePath(kind, current.version));
  if (sha256Hex(raw) !== current.bodySha256) {
    throw new Error(`${kind} ${current.version}: o arquivo não é o texto publicado`);
  }
  return { ...current, body: raw.toString('utf8') };
}

/** Versão aceita diferente da corrente. `field` é o nome no corpo do pedido. */
export class ConsentVersionError extends Error {
  readonly field: string;
  readonly expected: string;
  constructor(field: string, expected: string) {
    super(`${field} tem de ser a versão corrente (${expected})`);
    this.name = 'ConsentVersionError';
    this.field = field;
    this.expected = expected;
  }
}

export interface ConsentInput {
  userId: string;
  orgId: string;
  ip: string | null;
  ua: string | null;
  versions: Record<LegalKind, string | undefined>;
}

/**
 * Grava o aceite das duas versões correntes, na transação do tenant. Repetir é
 * inócuo (ON CONFLICT): a linha original, com seu instante e IP, prevalece.
 */
export async function recordConsents(tx: DbTransaction, input: ConsentInput): Promise<void> {
  for (const kind of LEGAL_KINDS) {
    const current = await currentTerms(kind, tx);
    if (input.versions[kind] !== current.version) {
      throw new ConsentVersionError(CONSENT_FIELD[kind], current.version);
    }
  }
  const ip = input.ip && isIP(input.ip) ? input.ip : null;
  const ua = input.ua ? input.ua.slice(0, 512) : null;
  await tx
    .insert(consents)
    .values(
      LEGAL_KINDS.map((kind) => ({
        userId: input.userId,
        orgId: input.orgId,
        kind,
        version: input.versions[kind] as string,
        ip,
        userAgent: ua,
      })),
    )
    .onConflictDoNothing({ target: [consents.userId, consents.kind, consents.version] });
}

/**
 * O usuário aceitou as versões correntes dos dois textos. `userId` null (chave
 * de API sem dono) vale para a org: basta um usuário dela ter aceito.
 * Chamado dentro de withTenant: o RLS prende a leitura à org.
 */
export async function hasCurrentConsent(tx: DbTransaction, userId: string | null): Promise<boolean> {
  const wanted = await Promise.all(LEGAL_KINDS.map((k) => currentTerms(k, tx)));
  const rows = await tx
    .select({ userId: consents.userId, kind: consents.kind, version: consents.version })
    .from(consents)
    .where(
      and(
        // Explícito além da RLS: um papel com BYPASSRLS não pode aceitar o aceite de outra org.
        sql`${consents.orgId} = app_org_id()`,
        userId === null ? undefined : eq(consents.userId, userId),
        inArray(
          consents.version,
          wanted.map((w) => w.version),
        ),
      ),
    );
  const byUser = new Map<string, Set<string>>();
  for (const r of rows) {
    if (!wanted.some((w) => w.kind === r.kind && w.version === r.version)) continue;
    const set = byUser.get(r.userId) ?? new Set<string>();
    set.add(r.kind);
    byUser.set(r.userId, set);
  }
  return [...byUser.values()].some((kinds) => kinds.size === LEGAL_KINDS.length);
}

/**
 * Transição de 0009: sem aceite corrente, o run ainda passa se o ativo tem
 * autorização viva criada antes da 0009 (terms_version NULL). O aceite é pedido
 * no próximo acesso ao console; a autorização nova (POST .../authorization)
 * exige aceite e encerra a carência daquele ativo.
 */
export async function consentGrandfathered(
  tx: DbTransaction,
  assetId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const [row] = await tx
    .select({ id: authorizations.id })
    .from(authorizations)
    .where(
      and(
        eq(authorizations.assetId, assetId),
        isNull(authorizations.termsVersion),
        isNull(authorizations.revokedAt),
        lte(authorizations.windowFrom, now),
        sql`${authorizations.windowTo} > ${now}`,
      ),
    )
    .limit(1);
  return row !== undefined;
}
