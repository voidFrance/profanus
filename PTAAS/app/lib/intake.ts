import { createHash } from 'node:crypto';

/**
 * O que o dono do SaaS marca antes da varredura. Vira o JSON que
 * `profanus/access.py` já lê. Apenas o hash do formulário normalizado entra no escopo.
 */

export const INTAKE_CLASSES = [
  'public',
  'idor',
  'admin',
  'graphql',
  'reset',
  'login',
  'write',
  'race',
] as const;

export type IntakeClass = (typeof INTAKE_CLASSES)[number];

export interface IntakeAccount {
  name: string;
  role: string;
  id: string;
  username: string;
  password: string;
  capture: string;
  loginUrl: string;
  markerUrl: string;
  marker: string;
}

export interface IntakeInput {
  classes: IntakeClass[];
  accounts: IntakeAccount[];
  idorUrl: string;
  adminUrls: string[];
  adminMarker: string;
  graphqlUrl: string;
  resetUrl: string;
  loginUrl: string;
  postUrl: string;
  postBody: string;
  postField: string;
  postValue: string;
  raceUrl: string;
  raceState: string;
  raceBody: string;
}

export interface EngineIntake {
  classes: IntakeClass[];
  base: string;
  accounts: Array<{
    name: string;
    role: string;
    id: string;
    login: {
      method: 'POST';
      url: string;
      body: string;
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' };
    };
    capture: string;
    marker: { url: string; regex: string };
  }>;
  admin_marker?: string;
  surface: {
    idor?: string[];
    admin?: string[];
    graphql?: string[];
    reset?: string[];
    login?: string[];
    post?: Array<{ url: string; body: string; fields: Record<string, string> }>;
    race?: Array<{ url: string; state: string; method: 'POST'; body: string }>;
  };
}

export class IntakeError extends Error {
  readonly field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = 'IntakeError';
    this.field = field;
  }
}

const NAME = /^[A-Za-z0-9_-]{1,40}$/;
const CAPTURE = /^(cookie|json:[A-Za-z0-9_.]{1,80})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Caminho no ativo, ou URL absoluta cujo host é o autorizado. Vira `{base}/caminho`. */
export function urlOnHost(value: string, host: string): string | null {
  const raw = value.trim();
  if (!raw || raw.length > 500 || raw.includes('@') || raw.includes('\\')) return null;
  if (raw.startsWith('/') && !raw.startsWith('//')) return `{base}${raw}`;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port) return null;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.hostname.toLowerCase() !== host.toLowerCase()) return null;
  return `{base}${url.pathname}${url.search}`;
}

function needUrl(value: string, host: string, field: string): string {
  const next = urlOnHost(value, host);
  if (!next) throw new IntakeError(field, 'url fora do host autorizado');
  return next;
}

function readAccount(value: unknown, index: number): IntakeAccount {
  if (!isRecord(value)) throw new IntakeError(`accounts.${index}`, 'conta incompleta');
  const account: IntakeAccount = {
    name: text(value.name, 40),
    role: text(value.role, 40) || 'user',
    id: text(value.id, 80),
    username: text(value.username, 120),
    password: typeof value.password === 'string' ? value.password.slice(0, 200) : '',
    capture: text(value.capture, 90) || 'cookie',
    loginUrl: text(value.loginUrl, 500),
    markerUrl: text(value.markerUrl, 500),
    marker: text(value.marker, 200),
  };
  if (!NAME.test(account.name)) throw new IntakeError(`accounts.${index}.name`, 'nome da conta inválido');
  if (!NAME.test(account.role)) throw new IntakeError(`accounts.${index}.role`, 'papel da conta inválido');
  if (!account.username || !account.password) {
    throw new IntakeError(`accounts.${index}.password`, 'a conta de teste precisa de usuário e senha');
  }
  if (!CAPTURE.test(account.capture)) throw new IntakeError(`accounts.${index}.capture`, 'captura inválida');
  return account;
}

function marked(accounts: IntakeAccount[], host: string): IntakeAccount[] {
  return accounts.filter((account) => account.marker && urlOnHost(account.markerUrl, host));
}

export function parseIntake(raw: unknown, host: string): EngineIntake | null {
  if (raw == null) return null;
  if (!isRecord(raw)) throw new IntakeError('intake', 'intake inválido');
  if (!Array.isArray(raw.classes) || raw.classes.length === 0) {
    throw new IntakeError('classes', 'selecione ao menos uma classe');
  }
  const classes = raw.classes;
  const chosen = new Set<IntakeClass>();
  for (const item of classes) {
    if (typeof item !== 'string' || !INTAKE_CLASSES.includes(item as IntakeClass)) {
      throw new IntakeError('classes', 'classe desconhecida');
    }
    chosen.add(item as IntakeClass);
  }

  const accounts = (Array.isArray(raw.accounts) ? raw.accounts : []).slice(0, 4).map(readAccount);
  const base = host.includes(':') && !host.startsWith('[') ? `http://${host}` : `https://${host}`;

  const surface: EngineIntake['surface'] = {};
  if (chosen.has('idor')) {
    const withMarker = marked(accounts, host);
    if (withMarker.length < 2) {
      throw new IntakeError('accounts', `precisa de 2 contas com marcador (tem ${withMarker.length})`);
    }
    if (withMarker.filter((account) => account.id).length < 2) {
      throw new IntakeError('accounts', 'as contas nao declaram o proprio id');
    }
    const rawUrls = (Array.isArray(raw.idorUrls) ? raw.idorUrls : [raw.idorUrl])
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '');
    if (rawUrls.length === 0) throw new IntakeError('idorUrl', 'sem URLs de idor no intake (surface.idor)');
    const urls = rawUrls.slice(0, 8).map((item) => needUrl(item, host, 'idorUrl'));
    surface.idor = urls;
  }
  if (chosen.has('admin')) {
    const rawUrls = (Array.isArray(raw.adminUrls) ? raw.adminUrls : [])
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '');
    if (rawUrls.length === 0) throw new IntakeError('adminUrls', 'sem URLs de admin no intake (surface.admin)');
    const urls = rawUrls.slice(0, 8).map((item) => needUrl(item, host, 'adminUrls'));
    const marker = text(raw.adminMarker, 200);
    if (!marker) throw new IntakeError('adminMarker', 'sem admin_marker no intake');
    surface.admin = urls;
  }
  if (chosen.has('graphql')) {
    const value = text(raw.graphqlUrl, 500);
    if (!value) throw new IntakeError('graphqlUrl', 'sem endpoint GraphQL no intake (surface.graphql)');
    surface.graphql = [needUrl(value, host, 'graphqlUrl')];
  }
  if (chosen.has('reset')) {
    const value = text(raw.resetUrl, 500);
    if (!value) throw new IntakeError('resetUrl', 'sem URL de reset no intake (surface.reset)');
    surface.reset = [needUrl(value, host, 'resetUrl')];
  }
  if (chosen.has('login')) {
    const value = text(raw.loginUrl, 500);
    if (!value) throw new IntakeError('loginUrl', 'sem URL de login no intake (surface.login)');
    surface.login = [needUrl(value, host, 'loginUrl')];
  }
  if (chosen.has('write')) {
    if (accounts.length < 1) throw new IntakeError('accounts', 'sem conta de sessao');
    const fields: Record<string, string> = {};
    const field = text(raw.postField, 40);
    const value = text(raw.postValue, 80);
    if (!field || !value) throw new IntakeError('postField', 'sem campos a injectar (surface.post[].fields)');
    fields[field] = value;
    surface.post = [{
      url: needUrl(text(raw.postUrl, 500), host, 'postUrl'),
      body: text(raw.postBody, 500),
      fields,
    }];
  }
  if (chosen.has('race')) {
    const urlValue = text(raw.raceUrl, 500);
    const stateValue = text(raw.raceState, 500);
    if (!urlValue || !stateValue) throw new IntakeError('raceUrl', 'sem surface.race no intake');
    surface.race = [{
      url: needUrl(urlValue, host, 'raceUrl'),
      state: needUrl(stateValue, host, 'raceState'),
      method: 'POST',
      body: text(raw.raceBody, 500),
    }];
  }

  const engineAccounts = (chosen.has('idor') || chosen.has('admin') || chosen.has('write') || chosen.has('login')
    ? accounts
    : []
  ).map((account) => ({
    name: account.name,
    role: account.role,
    id: account.id,
    login: {
      method: 'POST' as const,
      url: needUrl(account.loginUrl, host, `accounts.${account.name}.loginUrl`),
      body: `username=${encodeURIComponent(account.username)}&password=${encodeURIComponent(account.password)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' as const },
    },
    capture: account.capture,
    marker: {
      url: needUrl(account.markerUrl, host, 'markerUrl'),
      regex: escapeRegex(account.marker),
    },
  }));

  const intake: EngineIntake = { classes: [...chosen], base, accounts: engineAccounts, surface };
  if (chosen.has('admin')) intake.admin_marker = text(raw.adminMarker, 200);
  return intake;
}

/** O que pode ir para o audit log: classes, nunca senha. */
export function intakeAudit(raw: unknown): { classes: string[] } {
  if (!isRecord(raw) || !Array.isArray(raw.classes)) return { classes: [] };
  return {
    classes: raw.classes.filter((item): item is string => typeof item === 'string').slice(0, 8),
  };
}

export function accountsFileAllowed(
  intake: unknown,
  canonical: string | null | undefined,
  sha: string | null | undefined,
): boolean {
  if (intake == null || !canonical || !sha) return false;
  const got = createHash('sha256').update(canonical, 'utf8').digest('hex');
  return got === sha;
}
