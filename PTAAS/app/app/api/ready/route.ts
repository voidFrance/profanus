import type { PoolClient } from 'pg';
import { NextResponse } from 'next/server';
import { pool } from '@/db/client';

/**
 * Prontidão: `SELECT 1` na base de dados com prazo de 2 s. Devolve 200 quando a
 * BD responde e 503 quando não responde. Nunca expõe DSN, host, utilizador,
 * mensagem do driver nem stack — o corpo é sempre o mesmo par de campos.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DB_TIMEOUT_MS = 2000;
const TIMEOUT = Symbol('db-timeout');
const NO_STORE = { 'Cache-Control': 'no-store' } as const;

async function pingDatabase(): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof TIMEOUT>((resolve) => {
    timer = setTimeout(() => resolve(TIMEOUT), DB_TIMEOUT_MS);
  });

  const connect = pool.connect();
  let client: PoolClient | null = null;
  let ok = false;

  try {
    const first = await Promise.race([connect, deadline]);
    if (first === TIMEOUT) {
      // A ligação pode chegar depois do prazo: destruí-la em vez de a devolver ao pool.
      void connect.then((late) => late.release(true)).catch(() => {});
      return false;
    }
    client = first;

    const result = await Promise.race([client.query('SELECT 1'), deadline]);
    if (result === TIMEOUT) {
      client.release(true);
      client = null;
      return false;
    }

    ok = true;
    return true;
  } catch {
    return false;
  } finally {
    // Sucesso devolve a ligação ao pool; qualquer falha destrói-a.
    if (client) client.release(!ok);
    clearTimeout(timer);
  }
}

export async function GET(): Promise<NextResponse> {
  const reachable = await pingDatabase();
  const body = reachable
    ? { status: 'ready', db: 'ok' }
    : { status: 'not_ready', db: 'unreachable' };
  return NextResponse.json(body, {
    status: reachable ? 200 : 503,
    headers: NO_STORE,
  });
}
