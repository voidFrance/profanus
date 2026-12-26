import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { apiError, unauthorized } from '@/lib/api-error';
import { requireRequestAuth, resolveClientIp, UnauthorizedError } from '@/lib/auth';
import { CsrfError, requireCsrf } from '@/lib/csrf';
import { limitIpAndUser, rateLimitExceededResponse } from '@/lib/ratelimit';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const FOUR_DEVS_URL = 'https://www.4devs.com.br/ferramentas_online.php';
const TIMEOUT_MS = 4000;

interface GeneratedIdentity {
  name: string;
  role: 'user' | 'admin';
  id: string;
  username: string;
  password: string;
  marker: string;
}

interface FourDevsPerson {
  nome?: string;
  email?: string;
  senha?: string;
}

function slugPart(input: string, fallback: string): string {
  const clean = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 24);
  return clean || fallback;
}

function randomPassword(): string {
  return `Pf!${crypto.randomBytes(8).toString('base64url')}`;
}

function makeIdentity(
  role: 'user' | 'admin',
  idx: number,
  person?: FourDevsPerson,
): GeneratedIdentity {
  const tag = crypto.randomBytes(3).toString('hex');
  const rawName = (person?.nome || '').trim();
  const shortName = rawName ? slugPart(rawName.split(/\s+/)[0] || '', role) : `conta${idx}`;
  const rawLocal = (person?.email || '').split('@')[0] || shortName;
  const local = slugPart(rawLocal, `teste${idx}`);
  // Domínio RFC 2606 (.test) para nunca colidir com e-mail real de terceiros.
  const username = `${local}.${tag}@profanus.test`;
  const pwd = (person?.senha || '').trim();
  const password = pwd.length >= 8 ? pwd : randomPassword();
  return {
    name: idx === 1 ? 'alice' : 'bruno',
    role,
    id: `${idx === 1 ? '1001' : '1002'}`,
    username,
    password,
    marker: `pf-marker-${role}-${tag}`,
  };
}

async function fetchFrom4Devs(): Promise<FourDevsPerson[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(FOUR_DEVS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: 'acao=gerar_pessoa&pontuacao=N&idade=28&txt_qtde=2',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data) || data.length === 0) return null;
    return data.slice(0, 2) as FourDevsPerson[];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  try {
    requireCsrf(request);
  } catch (err) {
    if (err instanceof CsrfError) return apiError('forbidden', err.message, 403);
    throw err;
  }

  let userId: string;
  try {
    const auth = await requireRequestAuth(request);
    if (auth.via !== 'session') {
      return apiError('forbidden', 'Requer sessão de usuário', 403);
    }
    userId = auth.userId;
  } catch (err) {
    if (err instanceof UnauthorizedError) return unauthorized();
    throw err;
  }

  const rl = await limitIpAndUser({
    scope: 'assets:test_identities',
    ip: resolveClientIp(request),
    userId,
    userMax: 40,
    ipMax: 80,
    windowSec: 3600,
  });
  if (!rl.ok) return rateLimitExceededResponse(rl.resetAt);

  const people = await fetchFrom4Devs();
  const source: '4devs' | 'local' = people && people.length >= 2 ? '4devs' : 'local';

  const accounts: GeneratedIdentity[] = [
    makeIdentity('user', 1, people?.[0]),
    makeIdentity('admin', 2, people?.[1]),
  ];

  return NextResponse.json({ source, accounts }, { status: 200, headers: NO_STORE });
}
