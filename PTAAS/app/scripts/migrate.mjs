#!/usr/bin/env node
// Runner de migrações: db/migrations/NNNN_*.sql, por ordem, cada ficheiro na sua transação.
//
//   DATABASE_URL=... node scripts/migrate.mjs [--baseline-through NNNN] [--dir <pasta>]
//
// - schema_migrations(filename, sha256, applied_at) regista o que foi aplicado.
// - Advisory lock de sessão: dois runners em simultâneo não se atropelam.
// - Ficheiro já aplicado cujo sha256 mudou => exit 3 (drift), nomeando o ficheiro, antes de aplicar seja o que for.
// - --baseline-through NNNN: para bases criadas à mão (psql) antes do runner. Só vale com
//   schema_migrations vazia e a tabela orgs presente. Regista 0001..NNNN sem as correr,
//   exceto onde o sentinel (0005, 0006, 0010) diz que o ficheiro nunca correu: esses correm.
//   0005/0006/0010 são re-executáveis (IF NOT EXISTS / ON CONFLICT), então "correr" é seguro.
// - db/policies.sql: app_org_id() é criada ali e não nas migrações (0009 já a usa), por isso o
//   runner cria a função antes de tudo e reaplica policies.sql (idempotente) depois de aplicar algo.
//
// Exit: 0 ok | 1 erro | 2 uso | 3 drift.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const HERE = dirname(fileURLToPath(import.meta.url));
const DB_DIR = resolve(HERE, '..', 'db');
const LOCK_KEY = 5_150_011; // arbitrário e fixo: "profanus migrate"
const EXIT_DRIFT = 3;

// ficheiro (prefixo NNNN) -> SQL que devolve true se o efeito do ficheiro já existe.
const SENTINELS = {
  '0005': `SELECT to_regclass('public.authorizations') IS NOT NULL`,
  '0006': `SELECT to_regclass('public.password_resets') IS NOT NULL`,
  '0010': `SELECT EXISTS (SELECT 1 FROM terms_versions WHERE version = '2026-12-03' AND kind = 'terms')`,
  '0018': `SELECT to_regclass('public.pending_registrations') IS NOT NULL`,
  '0019': `SELECT to_regprocedure('public.credit_refund_payment(text,text,jsonb)') IS NOT NULL`,
};

function usage(msg) {
  if (msg) console.error(`migrate: ${msg}`);
  console.error('uso: DATABASE_URL=... node scripts/migrate.mjs [--baseline-through NNNN] [--dir <pasta>]');
  process.exit(2);
}

function parseArgs(argv) {
  const out = { baseline: null, dir: join(DB_DIR, 'migrations') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--baseline-through') {
      const v = argv[++i];
      if (!/^\d{4}$/.test(v ?? '')) usage('--baseline-through exige NNNN (4 dígitos)');
      out.baseline = v;
    } else if (a === '--dir') {
      if (!argv[i + 1]) usage('--dir exige uma pasta');
      out.dir = resolve(argv[++i]);
    } else {
      usage(`argumento desconhecido: ${a}`);
    }
  }
  return out;
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function loadFiles(dir) {
  const names = readdirSync(dir).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();
  const seen = new Set();
  for (const n of names) {
    const p = n.slice(0, 4);
    if (seen.has(p)) throw new Error(`prefixo duplicado ${p} em ${dir}`);
    seen.add(p);
  }
  return names.map((name) => {
    const body = readFileSync(join(dir, name));
    return { name, prefix: name.slice(0, 4), body: body.toString('utf8'), sha: sha256(body) };
  });
}

async function applyFile(client, f) {
  await client.query('BEGIN');
  try {
    await client.query(f.body);
    await client.query('INSERT INTO schema_migrations (filename, sha256) VALUES ($1, $2)', [f.name, f.sha]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    err.migrationFile = f.name;
    throw err;
  }
}

async function ensureAppOrgId(client) {
  const { rows } = await client.query(`SELECT to_regprocedure('app_org_id()') IS NOT NULL AS ok`);
  if (rows[0].ok) return;
  const policies = readFileSync(join(DB_DIR, 'policies.sql'), 'utf8');
  const m = policies.match(/CREATE OR REPLACE FUNCTION app_org_id\(\)[\s\S]*?\$\$;/);
  if (!m) throw new Error('db/policies.sql: definição de app_org_id() não encontrada');
  await client.query(m[0]);
}

async function main() {
  const { baseline, dir } = parseArgs(process.argv.slice(2));
  const url = process.env.DATABASE_URL?.trim();
  if (!url) usage('DATABASE_URL não definido');

  const files = loadFiles(dir);
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  let code = 0;
  try {
    // 0007/0008 criam funções SECURITY DEFINER: com o role da app (NOBYPASSRLS)
    // elas ficariam sujeitas ao RLS do dono e os agregados voltariam vazios.
    const { rows: roleRows } = await client.query(
      'SELECT rolsuper OR rolbypassrls AS ok FROM pg_roles WHERE rolname = current_user',
    );
    if (!roleRows[0]?.ok) {
      throw new Error('migrações exigem role superuser/BYPASSRLS (funções SECURITY DEFINER)');
    }
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   text PRIMARY KEY,
      sha256     text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);

    const recorded = new Map(
      (await client.query('SELECT filename, sha256 FROM schema_migrations')).rows.map((r) => [r.filename, r.sha256]),
    );

    // 1. drift: tudo o que já está registado tem de bater, antes de aplicar o que quer que seja.
    const drifted = files.filter((f) => recorded.has(f.name) && recorded.get(f.name) !== f.sha);
    if (drifted.length) {
      for (const f of drifted) {
        console.error(`migrate: DRIFT em ${f.name}: sha256 aplicado ${recorded.get(f.name)}, ficheiro ${f.sha}`);
      }
      code = EXIT_DRIFT;
    }
  if (code === 0) {
    for (const name of recorded.keys()) {
      if (!files.some((f) => f.name === name)) console.warn(`migrate: aviso: ${name} está registado mas não existe em ${dir}`);
    }

    await ensureAppOrgId(client);

    // 2. baseline
    let baselined = 0;
    if (baseline) {
      if (recorded.size > 0) throw new Error('--baseline-through exige schema_migrations vazia');
      const { rows } = await client.query(`SELECT to_regclass('public.orgs') IS NOT NULL AS ok`);
      if (!rows[0].ok) throw new Error('--baseline-through exige uma base existente (tabela orgs ausente)');
      for (const f of files.filter((x) => x.prefix <= baseline)) {
        const sentinel = SENTINELS[f.prefix];
        const present = sentinel ? Object.values((await client.query(sentinel)).rows[0])[0] === true : true;
        if (present) {
          await client.query('INSERT INTO schema_migrations (filename, sha256) VALUES ($1, $2)', [f.name, f.sha]);
          console.log(`baseline ${f.name}`);
        } else {
          console.log(`baseline ${f.name}: sentinel ausente, a executar`);
          await applyFile(client, f);
        }
        recorded.set(f.name, f.sha);
        baselined++;
      }
    }

    // 3. pendentes
    let applied = 0;
    for (const f of files) {
      if (recorded.has(f.name)) continue;
      console.log(`apply ${f.name}`);
      await applyFile(client, f);
      recorded.set(f.name, f.sha);
      applied++;
    }

    if (applied > 0) {
      await client.query(readFileSync(join(DB_DIR, 'policies.sql'), 'utf8'));
      console.log('policies.sql reaplicada');
    }
    console.log(`migrate: baseline ${baselined}, applied ${applied}, up-to-date ${files.length - baselined - applied}`);
    console.log(`migrate: ${applied} applied`);
  }
  } catch (err) {
    console.error(`migrate: falhou${err.migrationFile ? ` em ${err.migrationFile}` : ''}: ${err.message}`);
    code = 1;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => {});
    await client.end().catch(() => {});
  }
  process.exit(code);
}

main().catch((err) => {
  console.error(`migrate: ${err.message}`);
  process.exit(1);
});
