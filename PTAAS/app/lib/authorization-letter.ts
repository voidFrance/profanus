/**
 * Carta de autorização (T7): o modelo vive em content/legal/letter-<versão da
 * carta>.html; a versão da carta é authorizations.letter_version ou, na falta,
 * content/legal/letter-map.json[termsVersion] (D7: carta e Termos versionam à parte); aqui só se preenche e se embrulha para impressão. O sha256 do
 * rodapé é o do conteúdo preenchido (o que fica entre os marcadores), e é o
 * mesmo gravado em authorizations.pdf_sha256 quando a autorização é declarada.
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { DbTransaction } from '../db/client.ts';
import { assets, authorizations, orgs } from '../db/schema.ts';
import { sha256Hex } from './consent.ts';

export interface LetterFields {
  authorizationId: string;
  org: string;
  target: string;
  termsVersion: string;
  /** authorizations.letter_version (0015); ausente/null => letter-map.json[termsVersion]. */
  letterVersion?: string | null | undefined;
  methods: string[];
  maxRps: number;
  windowFrom: Date;
  windowTo: Date;
  exclusions: string[];
  notifiedProvider: boolean;
  acceptedBy: string;
  acceptedAt: Date;
  acceptedIp: string | null;
  acceptedUa: string | null;
}

export const LETTER_OPEN = '<main id="carta">';
export const LETTER_CLOSE = '</main>';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

const VERSION_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

function legalDir(): string {
  return path.join(process.cwd(), 'content', 'legal');
}

/** terms_version -> letter_version, de content/legal/letter-map.json. */
export async function readLetterMap(): Promise<Record<string, string>> {
  const raw = await readFile(path.join(legalDir(), 'letter-map.json'), 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('letter-map.json: esperado objeto {termos: carta}');
  }
  return parsed as Record<string, string>;
}

/** letter_version gravada, senão o mapa. Sem nenhuma das duas: erro, nunca um padrão. */
export async function resolveLetterVersion(
  termsVersion: string,
  letterVersion?: string | null,
): Promise<string> {
  if (!VERSION_RE.test(termsVersion)) throw new Error('versão inválida');
  const version = letterVersion ?? (await readLetterMap())[termsVersion];
  if (version === undefined || !VERSION_RE.test(version)) {
    throw new Error(`carta: sem modelo para os Termos ${termsVersion} (letter-map.json)`);
  }
  return version;
}

async function readTemplate(termsVersion: string, letterVersion?: string | null): Promise<string> {
  const version = await resolveLetterVersion(termsVersion, letterVersion);
  const file = path.join(legalDir(), `letter-${version}.html`);
  try {
    return await readFile(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`carta: modelo letter-${version}.html não existe (Termos ${termsVersion})`);
    }
    throw err;
  }
}

function list(values: string[]): string {
  return values.length === 0 ? '—' : values.join(', ');
}

/** Valores já escapados; o modelo é a única fonte de marcação e de texto jurídico. */
function placeholders(f: LetterFields): Record<string, string> {
  return {
    authorizationId: f.authorizationId,
    org: f.org,
    target: f.target,
    termsVersion: f.termsVersion,
    methods: list(f.methods),
    maxRps: String(f.maxRps),
    windowFrom: f.windowFrom.toISOString(),
    windowTo: f.windowTo.toISOString(),
    exclusions: list(f.exclusions),
    notifiedProvider: f.notifiedProvider ? 'sim' : 'não',
    acceptedBy: f.acceptedBy,
    acceptedAt: f.acceptedAt.toISOString(),
    acceptedIp: f.acceptedIp ?? '—',
    acceptedUa: f.acceptedUa ?? '—',
  };
}

export async function renderLetterContent(fields: LetterFields): Promise<string> {
  const template = await readTemplate(fields.termsVersion, fields.letterVersion);
  const values = placeholders(fields);
  return template.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new Error(`modelo da carta: campo desconhecido ${match}`);
    return escapeHtml(value);
  });
}

const PRINT_CSS = `
  @page { size: A4; margin: 20mm; }
  :root { color-scheme: light; }
  body { margin: 0; background: #f4f1ec; color: #1c1a17; font: 11pt/1.55 Georgia, "Times New Roman", serif; }
  main, footer { max-width: 170mm; margin: 0 auto; padding: 12mm 0 0; }
  h1 { font-size: 16pt; line-height: 1.2; margin: 0 0 4mm; }
  .draft { border-left: 2px solid #9a3412; padding: 1mm 3mm; color: #9a3412; }
  dl { display: grid; grid-template-columns: 52mm 1fr; gap: 2mm 4mm; margin: 6mm 0; }
  dt { font-weight: 700; }
  dd { margin: 0; overflow-wrap: anywhere; }
  footer { border-top: 1px solid #c9c2b8; margin-top: 8mm; padding-top: 3mm; font: 8pt/1.4 ui-monospace, monospace; color: #57524b; overflow-wrap: anywhere; }
  @media print { body { background: none; } }
`;

/** Documento completo para imprimir/salvar como PDF pelo navegador. */
export function wrapLetter(content: string, title: string): { html: string; contentSha256: string } {
  const contentSha256 = sha256Hex(content);
  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="robots" content="noindex">
<title>${escapeHtml(title)}</title>
<style>${PRINT_CSS}</style>
</head>
<body>
${LETTER_OPEN}${content}${LETTER_CLOSE}
<footer>sha256 do conteúdo: <span id="sha256">${contentSha256}</span></footer>
</body>
</html>
`;
  return { html, contentSha256 };
}

/**
 * Campos da carta a partir da linha gravada (dentro do withTenant). null se a
 * autorização não existe na org ou é anterior a 0009 (sem aceite declarado).
 */
export async function loadLetterFields(
  tx: DbTransaction,
  authorizationId: string,
): Promise<LetterFields | null> {
  const [row] = await tx
    .select({
      a: authorizations,
      org: orgs.name,
      target: assets.value,
    })
    .from(authorizations)
    .innerJoin(assets, eq(assets.id, authorizations.assetId))
    .innerJoin(orgs, eq(orgs.id, authorizations.orgId))
    .where(eq(authorizations.id, authorizationId))
    .limit(1);
  if (!row || row.a.termsVersion === null || row.a.acceptedAt === null) return null;
  return {
    authorizationId: row.a.id,
    org: row.org,
    target: row.target,
    termsVersion: row.a.termsVersion,
    letterVersion: row.a.letterVersion,
    methods: row.a.methods,
    maxRps: row.a.maxRps,
    windowFrom: row.a.windowFrom,
    windowTo: row.a.windowTo,
    exclusions: row.a.exclusions,
    notifiedProvider: row.a.notifiedProvider,
    acceptedBy: row.a.signedByEmail,
    acceptedAt: row.a.acceptedAt,
    acceptedIp: row.a.acceptedIp,
    acceptedUa: row.a.acceptedUa,
  };
}

export function letterTitle(fields: LetterFields): string {
  return `Carta de autorização · ${fields.target} · Termos ${fields.termsVersion}`;
}
