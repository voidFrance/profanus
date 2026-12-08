import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

/**
 * Em produção `DATABASE_URL` é obrigatório: sem ele a app ligaria a um Postgres
 * local com uma credencial conhecida (`profanus:profanus`) em vez de falhar alto.
 * Em dev e nos testes o fallback do contentor fica, para `HAS_DB` continuar a skipar.
 * No `next build` a URL fica vazia: o Pool só liga na primeira query, e o build não
 * deve tocar na BD (docs/OPERACAO.md §5); se tocar, falha alto por falta de ligação.
 */
function resolveConnectionString(): string | undefined {
  const configured = process.env.DATABASE_URL?.trim();
  if (configured) return configured;
  if (process.env.NEXT_PHASE === 'phase-production-build') return undefined;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('DATABASE_URL é obrigatório em produção (sem fallback de credencial)');
  }
  return 'postgres://profanus:profanus@127.0.0.1:5433/profanus';
}

const connectionString = resolveConnectionString();

export const pool = new Pool({ connectionString });
export const db = drizzle(pool, { schema });

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs a callback inside a Postgres transaction with `app.org_id` scoped locally
 * for Row Level Security (RLS).
 */
export async function withTenant<T>(
  orgId: string,
  fn: (tx: DbTransaction) => Promise<T>,
): Promise<T> {
  if (!UUID_RE.test(orgId)) {
    throw new Error('Invalid tenant orgId');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.org_id', ${orgId}, true)`);
    return fn(tx);
  });
}

/**
 * Lookup máquina-a-máquina (rotas /api/internal/* já autenticadas por HMAC): abre uma
 * transação com `app.operator = 'on'`, que as policies `*_operator_lookup` aceitam para
 * SELECT em assets/runs. Serve só para descobrir a org de um id; o resto passa por
 * withTenant(orgId).
 */
export async function withOperatorLookup<T>(fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // app.org_id sentinela: sem isto, app_org_id() IS NULL ativaria as policies
    // users_auth_lookup/api_keys_auth_lookup e este contexto leria todas as orgs.
    await tx.execute(
      sql`SELECT set_config('app.org_id', '00000000-0000-0000-0000-000000000000', true)`,
    );
    await tx.execute(sql`SELECT set_config('app.operator', 'on', true)`);
    return fn(tx);
  });
}
