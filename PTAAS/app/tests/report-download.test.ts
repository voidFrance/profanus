// Corre com DATABASE_URL de um Postgres efêmero (scripts/ephemeral-pg.sh) migrado.
import { register } from 'node:module';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { GET } = (await import(
  '../app/api/runs/[id]/report/route.ts'
)) as typeof import('../app/api/runs/[id]/report/route');
const { generateApiKey } = (await import('../lib/auth.ts')) as typeof import('../lib/auth');
const { evidenceRoot } = (await import('../lib/evidence-dir.ts')) as typeof import('../lib/evidence-dir');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SLUG = 'org-report-download';

let token = '';
let root = '';
let outside = '';
let assetId = '';
const prevDir = process.env.PROFANUS_EVIDENCE_DIR;

async function seedRun(state: string): Promise<string> {
  const id = randomUUID();
  await withTenant(ORG, (tx) =>
    tx.execute(sql`
      INSERT INTO runs (id, org_id, asset_id, state, finished_at)
      VALUES (${id}::uuid, ${ORG}::uuid, ${assetId}::uuid, ${state}, now())`),
  );
  return id;
}

async function download(id: string, query = '') {
  return GET(
    new Request(`https://app.profanus.test/api/runs/${id}/report${query}`, {
      headers: { authorization: `Bearer ${token}` },
    }),
    { params: Promise.resolve({ id }) },
  );
}

test.before(async () => {
  if (!HAS_DB) return;
  root = await mkdtemp(path.join(tmpdir(), 'prof-ev-'));
  outside = await mkdtemp(path.join(tmpdir(), 'prof-outside-'));
  process.env.PROFANUS_EVIDENCE_DIR = root;
  await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${ORG}'::uuid, 'Org Relatorio', '${SLUG}')`);
  const key = generateApiKey();
  assetId = randomUUID();
  await withTenant(ORG, async (tx) => {
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token)
      VALUES (${assetId}::uuid, ${ORG}::uuid, 'domain', 'report.example.test', 't')`);
    await tx.execute(sql`
      INSERT INTO api_keys (org_id, name, prefix, key_hash, scopes)
      VALUES (${ORG}::uuid, 'report', ${key.prefix}, ${key.hash}, ARRAY['read'])`);
  });
  token = key.token;
});

test.after(async () => {
  if (prevDir === undefined) delete process.env.PROFANUS_EVIDENCE_DIR;
  else process.env.PROFANUS_EVIDENCE_DIR = prevDir;
  if (HAS_DB) {
    await pool.query(`DELETE FROM orgs WHERE slug = '${SLUG}'`);
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
  await pool.end();
});

test('serves_md_json_sarif_with_their_content_types', { skip: !HAS_DB }, async () => {
  const id = await seedRun('done');
  await mkdir(path.join(root, id));
  await writeFile(path.join(root, id, 'report.md'), '# relatório\n');
  await writeFile(path.join(root, id, 'report.json'), '{"ok":true}');
  await writeFile(path.join(root, id, 'report.sarif'), '{"version":"2.1.0"}');

  const cases: Array<[string, string, string, string]> = [
    ['', 'text/markdown; charset=utf-8', 'md', '# relatório\n'],
    ['?format=md', 'text/markdown; charset=utf-8', 'md', '# relatório\n'],
    ['?format=json', 'application/json', 'json', '{"ok":true}'],
    ['?format=sarif', 'application/sarif+json', 'sarif', '{"version":"2.1.0"}'],
  ];
  for (const [query, type, ext, content] of cases) {
    const res = await download(id, query);
    assert.equal(res.status, 200, query);
    assert.equal(res.headers.get('content-type'), type);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.match(res.headers.get('content-disposition') ?? '', new RegExp(`filename="profanus-${id}-\\d{4}-\\d{2}-\\d{2}\\.${ext}"`));
    assert.equal(await res.text(), content);
  }
});

test('unknown_format_gets_400', { skip: !HAS_DB }, async () => {
  const id = await seedRun('done');
  assert.equal((await download(id, '?format=pdf')).status, 400);
  assert.equal((await download(id, '?format=__proto__')).status, 400);
});

test('run_not_done_gets_409', { skip: !HAS_DB }, async () => {
  const id = await seedRun('running');
  assert.equal((await download(id)).status, 409);
});

test('absent_file_gets_404', { skip: !HAS_DB }, async () => {
  const id = await seedRun('done');
  await mkdir(path.join(root, id));
  await writeFile(path.join(root, id, 'report.md'), 'x');
  assert.equal((await download(id, '?format=sarif')).status, 404);
});

test('path_traversal_in_id_never_reaches_the_filesystem', { skip: !HAS_DB }, async () => {
  await writeFile(path.join(outside, 'report.md'), 'SECRET');
  for (const bad of ['..', '../x', '%2e%2e%2f', `..%2f${path.basename(outside)}`]) {
    const res = await GET(
      new Request('https://app.profanus.test/api/runs/x/report', {
        headers: { authorization: `Bearer ${token}` },
      }),
      { params: Promise.resolve({ id: bad }) },
    );
    assert.equal(res.status, 404, bad);
    assert.doesNotMatch(await res.text(), /SECRET/);
  }
});

test('symlink_escaping_the_root_is_refused', { skip: !HAS_DB }, async () => {
  const id = await seedRun('done');
  await mkdir(path.join(root, id));
  await writeFile(path.join(outside, 'leak.md'), 'SECRET');
  await symlink(path.join(outside, 'leak.md'), path.join(root, id, 'report.md'));
  const res = await download(id);
  assert.equal(res.status, 404);
  assert.doesNotMatch(await res.text(), /SECRET/);

  const linkedDir = await seedRun('done');
  await mkdir(path.join(outside, 'dir'), { recursive: true });
  await writeFile(path.join(outside, 'dir', 'report.md'), 'SECRET');
  await symlink(path.join(outside, 'dir'), path.join(root, linkedDir));
  const viaDir = await download(linkedDir);
  assert.equal(viaDir.status, 404);
  assert.doesNotMatch(await viaDir.text(), /SECRET/);
});

test('evidence_root_requires_env_in_production_and_defaults_in_dev', () => {
  const env = process.env as Record<string, string | undefined>;
  const prev = { dir: env.PROFANUS_EVIDENCE_DIR, node: env.NODE_ENV };
  try {
    delete env.PROFANUS_EVIDENCE_DIR;
    env.NODE_ENV = 'production';
    assert.throws(() => evidenceRoot(), /PROFANUS_EVIDENCE_DIR/);
    env.NODE_ENV = 'development';
    assert.equal(evidenceRoot(), path.resolve(process.cwd(), '..', 'ev', 'runs'));
    env.PROFANUS_EVIDENCE_DIR = '/var/lib/profanus/evidence';
    env.NODE_ENV = 'production';
    assert.equal(evidenceRoot(), '/var/lib/profanus/evidence');
  } finally {
    if (prev.dir === undefined) delete env.PROFANUS_EVIDENCE_DIR;
    else env.PROFANUS_EVIDENCE_DIR = prev.dir;
    if (prev.node === undefined) delete env.NODE_ENV;
    else env.NODE_ENV = prev.node;
  }
});
