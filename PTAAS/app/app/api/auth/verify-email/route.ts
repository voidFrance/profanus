import { NextResponse } from 'next/server';
import { resolveClientIp } from '@/lib/auth';
import { limit, rateLimitExceededResponse } from '@/lib/ratelimit';
import { completePendingRegistration } from '@/lib/registration';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;
const VERIFY_IP_MAX = 30;
const VERIFY_WINDOW_SEC = 3600;

function baseUrl(): string {
  const url = (process.env.PROFANUS_BASE_URL ?? '').trim();
  return (url.length > 0 ? url : 'https://profanus.com.br').replace(/\/+$/, '');
}

function redirect(path: string): Response {
  const res = NextResponse.redirect(new URL(path, baseUrl()), 303);
  res.headers.set('Cache-Control', NO_STORE['Cache-Control']);
  return res;
}

export async function GET(request: Request): Promise<Response> {
  const ip = resolveClientIp(request);
  const ipLimit = await limit(`register:verify:${ip}`, VERIFY_IP_MAX, VERIFY_WINDOW_SEC);
  if (!ipLimit.ok) return rateLimitExceededResponse(ipLimit.resetAt);

  const token = new URL(request.url).searchParams.get('token')?.trim() ?? '';
  if (token.length < 20 || token.length > 200) {
    return redirect('/login?verify=invalid');
  }

  try {
    const result = await completePendingRegistration(token);
    if (!result) return redirect('/login?verify=invalid');
    if (result.setupToken) {
      return redirect(`/redefinir?token=${encodeURIComponent(result.setupToken)}`);
    }
    return redirect('/login?verified=1');
  } catch {
    return redirect('/login?verify=error');
  }
}