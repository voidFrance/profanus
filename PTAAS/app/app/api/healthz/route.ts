import { NextResponse } from 'next/server';

/**
 * Liveness puro: prova que o processo Next responde. Não toca na base de dados
 * nem em nenhum recurso externo, por isso não serve como prontidão.
 */

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NO_STORE = { 'Cache-Control': 'no-store' } as const;

export function GET(): NextResponse {
  return NextResponse.json({ status: 'ok' }, { status: 200, headers: NO_STORE });
}
