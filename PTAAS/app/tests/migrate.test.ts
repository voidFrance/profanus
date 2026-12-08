// scripts/migrate.mjs: aplicação limpa, segunda corrida idempotente, baseline e drift (exit 3).
// Corre: TEST_DATABASE_URL=postgres://<superuser>@127.0.0.1:<porta>/postgres node --test tests/migrate.test.ts
// Use scripts/ephemeral-pg.sh. Cada caso cria (e apaga) a sua própria base: a URL só precisa de
// poder CREATE DATABASE. Sem TEST_DATABASE_URL, skip honesto — nunca cai em DATABASE_URL/.env.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import pg from 'pg';

const ADMIN_URL = process.env.TEST_DATABASE_URL?.trim();
const SKIP = ADMIN_URL ? false : 'TEST_DATABASE_URL não definido (use scripts/ephemeral-pg.sh); nada foi tocado';

const APP = new URL('..', import.meta.url).pathname;
const MIGRATE = join(APP, 'scripts', 'migrate.mjs');
const MIGRATIONS = join(APP, 'db', 'migrations');
const POLICIES = join(APP, 'db', 'policies.sql');

function urlFor(dbName: string): string {
  const u = new URL(ADMIN_URL as string);
  u.pathname = `/${dbName}`;
  return u.toString();
}

async function withAdmin<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: ADMIN_URL });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function withFreshDb(fn: (url: string) => Promise<void>): Promise<void> {
  const name = `migtest_${randomBytes(6).toString('hex')}`;
  await withAdmin((c) => c.query(`CREATE DATABASE ${name}`));
  try {
    await fn(urlFor(name));
  } finally {
    await withAdmin((c) => c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`));
  }
}

function migrate(url: string, ...args: string[]) {
  const r = spawnSync(process.execPath, [MIGRATE, ...args], {
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

const files = readdirSync(MIGRATIONS).filter((n) => /^\d{4}_.+\.sql$/.test(n)).sort();

async function query<T extends pg.QueryResultRow>(url: string, text: string): Promise<T[]> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    return (await c.query<T>(text)).rows;
  } finally {
    await c.end();
  }
}

test('migrate.mjs: aplicação limpa e segunda corrida idempotente', { skip: SKIP }, async () => {
  await withFreshDb(async (url) => {
    const first = migrate(url);
    assert.equal(first.status, 0, first.out);
    assert.match(first.out, new RegExp(`${files.length} applied`));

    const rows = await query<{ filename: string }>(url, 'SELECT filename FROM schema_migrations ORDER BY filename');
    assert.deepEqual(rows.map((r) => r.filename), files);

    const second = migrate(url);
    assert.equal(second.status, 0, second.out);
    assert.match(second.out, /\b0 applied/);
    assert.match(second.out, new RegExp(`up-to-date ${files.length}`));

    const gate = await query<{ f: boolean }>(url, `SELECT to_regprocedure('run_gate_check(uuid)') IS NOT NULL AS f`);
    assert.equal(gate[0]?.f, true);
  });
});

test('migrate.mjs: --baseline-through 0010 numa base criada à mão', { skip: SKIP }, async () => {
  await withFreshDb(async (url) => {
    // ordem de docs/OPERACAO.md: 0001-0004, policies.sql, resto (0009 usa app_org_id()).
    const c = new pg.Client({ connectionString: url });
    await c.connect();
    try {
      for (const f of files.filter((n) => n < '0005')) await c.query(readFileSync(join(MIGRATIONS, f), 'utf8'));
      await c.query(readFileSync(POLICIES, 'utf8'));
      for (const f of files.filter((n) => n >= '0005' && n < '0011')) {
        await c.query(readFileSync(join(MIGRATIONS, f), 'utf8'));
      }
    } finally {
      await c.end();
    }

    const r = migrate(url, '--baseline-through', '0010');
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, new RegExp(`baseline 10, applied ${files.length - 10}`));

    // baseline não repete: com a tabela já preenchida o runner recusa.
    const again = migrate(url, '--baseline-through', '0010');
    assert.equal(again.status, 1, again.out);
    assert.match(again.out, /schema_migrations vazia/);
  });
});

test('migrate.mjs: drift de checksum sai com 3 e nomeia o ficheiro', { skip: SKIP }, async () => {
  await withFreshDb(async (url) => {
    const ok = migrate(url);
    assert.equal(ok.status, 0, ok.out);

    const dir = mkdtempSync(join(tmpdir(), 'migrate-drift-'));
    try {
      cpSync(MIGRATIONS, dir, { recursive: true });
      const target = files.find((n) => n.startsWith('0012_')) as string;
      writeFileSync(join(dir, target), `${readFileSync(join(dir, target), 'utf8')}-- drift\n`);

      const r = migrate(url, '--dir', dir);
      assert.equal(r.status, 3, r.out);
      assert.match(r.out, new RegExp(`DRIFT em ${target}`));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
