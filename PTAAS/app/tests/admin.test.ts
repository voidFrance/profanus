// Painel de admin — papel global, visão cross-org e ajuste de crédito.
// Corre: node --env-file=.env --test tests/admin.test.ts   (a partir de app/)
// Mesmo regime de ownership.test.ts: role NOBYPASSRLS, tabelas de tenant via
// withTenant; sem DATABASE_URL, skip honesto. Assume 0004..0008 + policies.
//
// A prova que importa: a visão enxerga mais de uma org (função SECURITY
// DEFINER) e o ajuste de crédito nunca deixa saldo negativo.
import { register } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'drizzle-orm';
import { pool, withTenant } from '../db/client.ts';

register(new URL('./esm-alias-loader.mjs', import.meta.url));

const { adminOverview, adjustCredits, CreditRangeError, isAdminUser } = (await import(
  '../lib/admin.ts'
)) as typeof import('../lib/admin');
const { createSession, generateApiKey, SESSION_COOKIE_NAME } = (await import(
  '../lib/auth.ts'
)) as typeof import('../lib/auth');
const { GET: orgsGet } = (await import(
  '../app/api/admin/orgs/route.ts'
)) as typeof import('../app/api/admin/orgs/route');
const { GET: runsGet } = (await import(
  '../app/api/admin/runs/route.ts'
)) as typeof import('../app/api/admin/runs/route');
const { GET: overviewGet } = (await import(
  '../app/api/admin/overview/route.ts'
)) as typeof import('../app/api/admin/overview/route');

const HAS_DB = !!process.env.DATABASE_URL;
const ORG_A = '77777777-7777-4777-8777-777777777777';
const ORG_B = '88888888-8888-4888-8888-888888888888';
const ORG_C = '99999999-9999-4999-8999-999999999999';
const ORGS = `('${ORG_A}'::uuid, '${ORG_B}'::uuid, '${ORG_C}'::uuid)`;

let adminId = '';
let comumId = '';
let adminCookie = '';
let comumCookie = '';
let adminApiKey = '';
const runsA: string[] = [];
let runB = '';

test.before(async () => {
  if (!HAS_DB) return;
  await pool.query(`DELETE FROM orgs WHERE id IN ${ORGS}`);
  await pool.query(
    `INSERT INTO orgs (id, name, slug) VALUES ('${ORG_A}'::uuid, 'Org A', 'admin-test-a'), ('${ORG_B}'::uuid, 'Org B', 'admin-test-b'), ('${ORG_C}'::uuid, 'Org C', 'admin-test-c')`,
  );

  adminId = await withTenant(ORG_A, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role, is_admin)
      VALUES (${ORG_A}::uuid, 'admin@admin.test', 'x', 'owner', true) RETURNING id`);
    await tx.execute(sql`INSERT INTO credit_wallets (org_id, balance) VALUES (${ORG_A}::uuid, 10)`);
    return (res.rows[0] as { id: string }).id;
  });
  comumId = await withTenant(ORG_B, async (tx) => {
    const res = await tx.execute(sql`
      INSERT INTO users (org_id, email, password_hash, role, is_admin)
      VALUES (${ORG_B}::uuid, 'comum@admin.test', 'x', 'owner', false) RETURNING id`);
    return (res.rows[0] as { id: string }).id;
  });

  adminCookie = `${SESSION_COOKIE_NAME}=${(await createSession(adminId)).token}`;
  comumCookie = `${SESSION_COOKIE_NAME}=${(await createSession(comumId)).token}`;

  // Chave criada PELO admin: resolve para o userId dele, mas é credencial de org.
  const key = generateApiKey();
  adminApiKey = key.token;
  await withTenant(ORG_A, (tx) =>
    tx.execute(sql`
      INSERT INTO api_keys (org_id, user_id, name, prefix, key_hash, scopes)
      VALUES (${ORG_A}::uuid, ${adminId}::uuid, 'admin-test', ${key.prefix}, ${key.hash}, ARRAY['read','write'])`),
  );

  // Fila: dois pending em A (o mais velho primeiro), um running em B, um done em A.
  await withTenant(ORG_A, async (tx) => {
    const asset = await tx.execute(sql`
      INSERT INTO assets (org_id, kind, value, verify_token)
      VALUES (${ORG_A}::uuid, 'domain', 'a.admin.test', 't') RETURNING id`);
    const assetId = (asset.rows[0] as { id: string }).id;
    for (const [ago, state] of [[600, 'pending'], [300, 'pending'], [60, 'done']] as const) {
      const r = await tx.execute(sql`
        INSERT INTO runs (org_id, asset_id, state, profile, started_at)
        VALUES (${ORG_A}::uuid, ${assetId}::uuid, ${state}, 'quick',
                now() - make_interval(secs => ${ago})) RETURNING id`);
      if (state === 'pending') runsA.push((r.rows[0] as { id: string }).id);
    }
  });
  runB = await withTenant(ORG_B, async (tx) => {
    const asset = await tx.execute(sql`
      INSERT INTO assets (org_id, kind, value, verify_token)
      VALUES (${ORG_B}::uuid, 'domain', 'b.admin.test', 't') RETURNING id`);
    const r = await tx.execute(sql`
      INSERT INTO runs (org_id, asset_id, state, started_at)
      VALUES (${ORG_B}::uuid, ${(asset.rows[0] as { id: string }).id}::uuid, 'running',
              now() - interval '450 seconds') RETURNING id`);
    return (r.rows[0] as { id: string }).id;
  });
});

function get(path: string, headers: Record<string, string> = {}): Request {
  return new Request(`https://app.profanus.test${path}`, { headers });
}

async function json<T>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

interface OrgRow {
  id: string;
  name: string;
  slug: string;
  balance: number;
  runs30d: number;
  lastRun: { at: string; state: string } | null;
  createdAt: string;
}
interface RunRow {
  id: string;
  orgId: string;
  target: string;
  state: string;
  profile: string;
  ageSeconds: number;
  authorizationId: string | null;
}
interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

/** Percorre todas as páginas; falha se alguma linha se repetir. */
async function walk<T extends { id: string }>(
  handler: (req: Request) => Promise<Response>,
  path: string,
): Promise<T[]> {
  const out: T[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 500; i++) {
    const sep = path.includes('?') ? '&' : '?';
    const url: string = cursor ? `${path}${sep}cursor=${encodeURIComponent(cursor)}` : path;
    const res = await handler(get(url, { cookie: adminCookie }));
    assert.equal(res.status, 200, url);
    const page = await json<Page<T>>(res);
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  assert.equal(new Set(out.map((r) => r.id)).size, out.length, 'linha repetida entre páginas');
  return out;
}

test('o papel e do usuario, nao da org', { skip: !HAS_DB }, async () => {
  assert.equal(await isAdminUser(adminId), true);
  assert.equal(await isAdminUser(comumId), false);
});

test('a visao atravessa orgs (funcao SECURITY DEFINER)', { skip: !HAS_DB }, async () => {
  const o = await adminOverview();
  assert.ok(o.orgs >= 2, `orgs=${o.orgs}`);
  assert.ok(o.users >= 2, `users=${o.users}`);
  assert.equal(typeof o.runsByState, 'object');
  assert.equal(typeof o.oldestPendingSeconds, 'number');
});

test('ajuste de credito grava saldo, transacao e audit', { skip: !HAS_DB }, async () => {
  const { balance } = await adjustCredits({ userId: adminId }, {
    orgId: ORG_A,
    delta: 90,
    reason: 'teste do painel',
  });
  assert.equal(balance, 100);

  const rows = await withTenant(ORG_A, (tx) =>
    tx.execute(sql`SELECT kind, delta, balance_after FROM credit_transactions
                    WHERE org_id = ${ORG_A}::uuid ORDER BY created_at DESC LIMIT 1`),
  );
  const tx1 = rows.rows[0] as { kind: string; delta: number; balance_after: number };
  assert.equal(tx1.kind, 'adjustment');
  assert.equal(tx1.delta, 90);
  assert.equal(tx1.balance_after, 100);
});

test('estorno nao deixa saldo negativo', { skip: !HAS_DB }, async () => {
  await assert.rejects(
    () => adjustCredits({ userId: adminId }, { orgId: ORG_A, delta: -1000, reason: 'estorno grande' }),
    /saldo insuficiente/,
  );
  const bal = await withTenant(ORG_A, (tx) =>
    tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${ORG_A}::uuid`),
  );
  assert.equal((bal.rows[0] as { balance: number }).balance, 100);
});

test('primeira concessao a org sem carteira cria a carteira', { skip: !HAS_DB }, async () => {
  const { balance } = await adjustCredits({ userId: adminId }, {
    orgId: ORG_C,
    delta: 25,
    reason: 'cortesia de boas-vindas',
  });
  assert.equal(balance, 25);
});

test('ajuste para org inexistente e recusado', { skip: !HAS_DB }, async () => {
  await assert.rejects(
    () => adjustCredits({ userId: adminId }, {
      orgId: '00000000-0000-4000-8000-000000000000',
      delta: 5,
      reason: 'org fantasma',
    }),
    /organização não existe/,
  );
});

for (const [nome, handler, path] of [
  ['orgs', orgsGet, '/api/admin/orgs'],
  ['runs', runsGet, '/api/admin/runs'],
  ['overview', overviewGet, '/api/admin/overview'],
] as const) {
  test(`${nome}: sem credencial -> 401`, { skip: !HAS_DB }, async () => {
    assert.equal((await handler(get(path))).status, 401);
  });

  test(`${nome}: nao-admin recebe 403`, { skip: !HAS_DB }, async () => {
    const res = await handler(get(path, { cookie: comumCookie }));
    assert.equal(res.status, 403);
    assert.equal((await json<{ code: string }>(res)).code, 'forbidden');
  });

  test(`${nome}: API key do proprio admin recebe 403 (papel global e so de sessao)`, { skip: !HAS_DB }, async () => {
    const res = await handler(get(path, { authorization: `Bearer ${adminApiKey}` }));
    assert.equal(res.status, 403);
  });
}

test('orgs: cada linha so carrega o que e da propria org', { skip: !HAS_DB }, async () => {
  const all = await walk<OrgRow>(orgsGet, '/api/admin/orgs?limit=1');
  const byId = new Map(all.map((o) => [o.id, o]));
  const a = byId.get(ORG_A);
  const b = byId.get(ORG_B);
  const c = byId.get(ORG_C);
  assert.ok(a && b && c, 'as três orgs do teste aparecem');

  assert.equal(a.balance, 100);
  assert.equal(a.runs30d, 3);
  assert.equal(a.lastRun?.state, 'done');
  assert.equal(a.slug, 'admin-test-a');

  assert.equal(b.balance, 0, 'B não tem carteira: 0, não o saldo de outra org');
  assert.equal(b.runs30d, 1);
  assert.equal(b.lastRun?.state, 'running');

  assert.equal(c.runs30d, 0);
  assert.equal(c.lastRun, null);
  assert.equal(c.balance, 25);

  assert.deepEqual(Object.keys(a).sort(), ['balance', 'createdAt', 'id', 'lastRun', 'name', 'runs30d', 'slug']);
});

test('runs: fila ordenada por espera, so estados abertos', { skip: !HAS_DB }, async () => {
  const all = await walk<RunRow>(runsGet, '/api/admin/runs?limit=1');
  const ours = all.filter((r) => r.orgId === ORG_A || r.orgId === ORG_B);
  assert.deepEqual(ours.map((r) => r.id), [runsA[0], runB, runsA[1]]);
  assert.ok(all.every((r) => r.state === 'pending' || r.state === 'running'));
  for (let i = 1; i < all.length; i++) {
    assert.ok(all[i - 1]!.ageSeconds >= all[i]!.ageSeconds, 'mais velho primeiro');
  }
  const first = ours[0]!;
  assert.equal(first.target, 'a.admin.test');
  assert.equal(first.profile, 'quick');
  assert.equal(first.authorizationId, null);
  assert.ok(first.ageSeconds >= 600 && first.ageSeconds < 700, `age=${first.ageSeconds}`);
});

test('runs: filtro por org nao vaza org que o admin nao pediu', { skip: !HAS_DB }, async () => {
  const rows = await walk<RunRow>(runsGet, `/api/admin/runs?orgId=${ORG_A}&limit=1`);
  assert.deepEqual(rows.map((r) => r.id), runsA);
  assert.ok(rows.every((r) => r.orgId === ORG_A));
  assert.ok(!rows.some((r) => r.id === runB));
});

test('runs e orgs: parametro invalido -> 400', { skip: !HAS_DB }, async () => {
  for (const [handler, path] of [
    [runsGet, '/api/admin/runs?orgId=nao-uuid'],
    [runsGet, '/api/admin/runs?limit=0'],
    [runsGet, '/api/admin/runs?cursor=lixo'],
    [orgsGet, '/api/admin/orgs?limit=201'],
    [orgsGet, `/api/admin/orgs?cursor=${Buffer.from("x|' OR 1=1").toString('base64url')}`],
  ] as const) {
    const res = await handler(get(path, { cookie: adminCookie }));
    assert.equal(res.status, 400, path);
    assert.equal((await json<{ code: string }>(res)).code, 'bad_request');
  }
});

test('ajuste acima do int4 vira CreditRangeError e nao grava transacao', { skip: !HAS_DB }, async () => {
  const snapshot = async () => {
    const r = await withTenant(ORG_A, (tx) =>
      tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${ORG_A}::uuid`),
    );
    const t = await withTenant(ORG_A, (tx) =>
      tx.execute(sql`SELECT count(*)::int AS n FROM credit_transactions
                      WHERE org_id = ${ORG_A}::uuid AND kind = 'adjustment'`),
    );
    return {
      balance: (r.rows[0] as { balance: number }).balance,
      adjustments: (t.rows[0] as { n: number }).n,
    };
  };
  const before = await snapshot();

  await assert.rejects(
    () =>
      adjustCredits(
        { userId: adminId },
        { orgId: ORG_A, delta: 2_147_483_647, reason: 'estouro de int4' },
      ),
    (e: unknown) => e instanceof CreditRangeError,
  );

  const after = await snapshot();
  assert.equal(after.balance, before.balance, 'estouro nao pode mexer no saldo');
  assert.equal(after.adjustments, before.adjustments, 'estouro nao pode gravar transacao');
});

test.after(async () => {
  if (HAS_DB) {
    await pool.query(`DELETE FROM orgs WHERE id IN ${ORGS}`);
  }
  await pool.end();
});
