/**
 * Smoke de créditos F1 contra o dev real — reserve/402/settle/refund +
 * idempotência HTTP + rate limit + pacotes + recoverStale com worker vivo.
 *
 * Uso (a partir de app/, dev de pé na 3000):
 *   node --env-file=.env scripts/smoke-credits.ts
 *
 * Regras: fixtures próprias (org/user/asset/runs com uuids prefixo 7),
 * rastro apagado no fim, carteira da demo (a90b2a95…) intocada. O run
 * 'running' da demo é blindado durante o worker (started_at guardado e
 * restaurado por extenso). Exit 0 só se todas as provas passarem.
 */
import { spawnSync } from 'node:child_process';
import { hash as argon2Hash } from '@node-rs/argon2';
import { sql } from 'drizzle-orm';
import { withTenant, pool } from '../db/client.ts';
import { reserveForRun } from '../lib/credits.ts';

const BASE = process.env.PROFANUS_BASE_URL ?? 'http://localhost:3000';
const QA_ORG = '77777777-7777-4777-8777-777777777701';
const QA_USER = '77777777-7777-4777-8777-777777777702';
const QA_ASSET = '77777777-7777-4777-8777-777777777703';
const QA_EMAIL = 'qa-credito@qa.profanus.test';
// A password QA não vive no repositório: um script de fumo aponta a QA real.
const QA_PASSWORD = process.env.PROFANUS_QA_PASSWORD?.trim() ?? '';
if (QA_PASSWORD.length < 12) {
  throw new Error(
    'PROFANUS_QA_PASSWORD não definido (mínimo 12 caracteres): a password QA não é versionada.',
  );
}
const QA_SLUG = 'org-qa-credito';
const RUN_PREFIX = '88888888-8888-4888-8888-88888888888';
const IDEM_KEY = 'qa-cred-smoke-2026a';
const STALE_SEC = 600; // run "morto" há 10 min; worker com STALE_MIN=1 pega.

type Check = { step: string; ok: boolean; detail: string };
const results: Check[] = [];
function check(step: string, ok: boolean, detail: string): void {
  results.push({ step, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${step} — ${detail}`);
}
function assertOk(step: string, ok: boolean, detail: string): void {
  check(step, ok, detail);
  if (!ok) throw new Error(`prova falhou: ${step} — ${detail}`);
}

function firstRow(res: unknown): any {
  const r = res as { rows?: unknown[] } | null | undefined;
  return (r?.rows?.[0] as any) ?? {};
}
type Pack = { code: string; priceCents: number; credits: number; bonusCredits: number };

/** Escrita/leitura no tenant QA (caminho RLS honesto). */
async function qaTx<T>(fn: (client: any) => Promise<T>): Promise<T> {
  return withTenant(QA_ORG, async (tx: any) => fn(tx));
}

async function balance(): Promise<number> {
  const r = await qaTx((tx) => tx.execute(sql`SELECT balance FROM credit_wallets WHERE org_id = ${QA_ORG}::uuid`));
  return Number(firstRow(r).balance);
}

let sessToken = '';
async function http(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${BASE}${path}`, {
    method,
    headers: {
      origin: BASE, // CSRF: same-origin dispensa double-submit
      ...(sessToken ? { cookie: `__Host-sess=${sessToken}` } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

/** Saldo da carteira da demo, pelo caminho RLS (GUC numa conexão dedicada). */
async function demoWallet(): Promise<number | undefined> {
  const c = await pool.connect();
  try {
    await c.query(`SELECT set_config('app.org_id', (SELECT id::text FROM orgs WHERE slug = 'demo-conselho'), false)`);
    const r = await c.query(`SELECT balance FROM credit_wallets WHERE org_id = (SELECT id FROM orgs WHERE slug = 'demo-conselho')`);
    return r.rows[0] ? Number(r.rows[0].balance) : undefined;
  } finally {
    c.release();
  }
}

/* ---------------------------------------------------------- fixtures */

async function wipeFixture(): Promise<void> {
  // Auditoria e rate limit não casam com FK da org: apagar pelo ator/chave.
  await pool.query(`DELETE FROM audit_log WHERE actor_id = '${QA_USER}'::uuid`);
  await pool.query(`DELETE FROM rate_limits WHERE key LIKE 'runs:create:user:${QA_USER}%' OR key LIKE 'runs:create:ip:%'`);
  // Janela de login do user de teste (re-execução do smoke não pode herdar 429).
  await pool.query(`DELETE FROM rate_limits WHERE key = 'login:email:${QA_EMAIL}' OR key LIKE 'login:ip:%'`);
  await pool.query(`DELETE FROM orgs WHERE id = '${QA_ORG}'::uuid`);
}

async function setupFixture(): Promise<void> {
  await wipeFixture();
  await pool.query(`INSERT INTO orgs (id, name, slug) VALUES ('${QA_ORG}'::uuid, 'Org QA Credito', '${QA_SLUG}')`);
  const passwordHash = await argon2Hash(QA_PASSWORD, { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await qaTx(async (tx) => {
    await tx.execute(sql`
      INSERT INTO users (id, org_id, email, password_hash, role)
      VALUES (${QA_USER}::uuid, ${QA_ORG}::uuid, ${QA_EMAIL}, ${passwordHash}, 'owner')`);
    await tx.execute(sql`
      INSERT INTO assets (id, org_id, kind, value, verify_token)
      VALUES (${QA_ASSET}::uuid, ${QA_ORG}::uuid, 'domain', 'qa-credits.example', 't')`);
    await tx.execute(sql`
      INSERT INTO credit_wallets (org_id, balance) VALUES (${QA_ORG}::uuid, 1000)`);
  });
}

async function teardownFixture(): Promise<void> {
  await wipeFixture();
}

/* ------------------------------------------------------------- stages */

/** Item 1: Idempotency-Key — replay 200 com o MESMO run; conflito 409 sem rastro. */
async function stageIdempotencia(): Promise<string> {
  const body = { assetId: QA_ASSET, profile: 'quick' };
  const h = { 'idempotency-key': IDEM_KEY };

  const p1 = await http('POST', '/api/runs', body, h);
  const j1: any = await p1.json();
  assertOk('idem: 1a chamada 201', p1.status === 201 && j1.run?.id && j1.credits?.balance === 995,
    `HTTP ${p1.status}, run=${j1.run?.id?.slice(0, 8)}, balance=${j1.credits?.balance}`);

  const p2 = await http('POST', '/api/runs', body, h);
  const j2: any = await p2.json();
  const ledger = await qaTx((tx) => tx.execute(
    sql`SELECT count(*)::int AS n FROM credit_transactions WHERE reference = ${j1.run.id}`));
  assertOk('idem: replay 200, mesmo run, sem 2a reserva',
    p2.status === 200 && j2.run?.id === j1.run.id && Number(firstRow(ledger).n) === 1 && (await balance()) === 995,
    `HTTP ${p2.status}, run=${j2.run?.id?.slice(0, 8)}, reservations=${firstRow(ledger).n}, wallet=${await balance()}`);

  const keyRow = await qaTx((tx) => tx.execute(
    sql`SELECT request_hash IS NOT NULL AND expires_at > now() AS valid FROM idempotency_keys WHERE org_id = ${QA_ORG}::uuid AND route = 'runs.create' AND key = ${IDEM_KEY}`));
  assertOk('idem: resposta guardada (TTL 24h)', firstRow(keyRow).valid === true,
    'idempotency_keys tem 1 linha valida para a chave');

  const p3 = await http('POST', '/api/runs', { assetId: QA_ASSET, profile: 'standard' }, h);
  const j3: any = await p3.json();
  const runs = await qaTx((tx) => tx.execute(sql`SELECT count(*)::int AS n FROM runs WHERE org_id = ${QA_ORG}::uuid`));
  assertOk('idem: mesma chave + corpo diferente → 409 sem rastro',
    p3.status === 409 && j3.code === 'idempotency_conflict' && Number(firstRow(runs).n) === 1 && (await balance()) === 995,
    `HTTP ${p3.status}, code=${j3.code}, runs na org=${firstRow(runs).n}, wallet=${await balance()}`);

  return j1.run.id;
}

/** Item 2: rate limit 6/h por user — 6 chamadas ok, 7a → 429 com Retry-After. */
async function stageRateLimit(): Promise<void> {
  // Higiene prévia: janela exata de 7 chamadas para o user de teste.
  await pool.query(`DELETE FROM rate_limits WHERE key = 'runs:create:user:${QA_USER}' OR key LIKE 'runs:create:ip:%'`);

  const codes: number[] = [];
  for (let i = 0; i < 7; i += 1) {
    const res = await http('POST', '/api/runs', { assetId: QA_ASSET, profile: 'quick' });
    codes.push(res.status);
    if (res.status === 429) {
      const j: any = await res.json();
      const retryAfter = Number(res.headers.get('retry-after'));
      // Nota: middleware e rota setam X-RateLimit-* e o Next mantém os dois
      // (headers.get pega o do middleware). O contrato é Retry-After + code.
      assertOk('429: 7a chamada barrada com Retry-After',
        j.code === 'rate_limited' && Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 3600,
        `codes=${codes.join(',')}, code=${j.code}, Retry-After=${retryAfter} (janela runs:create=3600s)`);
      break;
    }
  }
  assertOk('429: exatamente 6 criaram run e a 7a foi 429',
    codes.filter((c) => c === 201).length === 6 && codes[codes.length - 1] === 429,
    `codes=${codes.join(',')}`);

  const wallet = await balance();
  const reservations = await qaTx((tx) => tx.execute(
    sql`SELECT count(*)::int AS n FROM credit_transactions WHERE org_id = ${QA_ORG}::uuid AND kind = 'reservation'`));
  assertOk('429: nada debitado na chamada barrada', wallet === 965 && Number(firstRow(reservations).n) === 7,
    `wallet=${wallet} (1000-5-30), reservations=${firstRow(reservations).n}`);
}

/** Item 3: credit_packages — p50/p200/p500 com preço e bônus corretos no GET. */
async function stagePacotes(): Promise<void> {
  const res = await http('GET', '/api/credits');
  const j: any = await res.json();
  const pk = (j.packages ?? []) as Pack[];
  const byCode = new Map<string, Pack>(pk.map((p) => [p.code, p] as const));
  const esperado = [
    { code: 'p50', priceCents: 5000, credits: 50, bonusCredits: 0 },
    { code: 'p200', priceCents: 20000, credits: 200, bonusCredits: 20 },
    { code: 'p500', priceCents: 50000, credits: 500, bonusCredits: 100 },
  ];
  let ok = res.status === 200 && pk.length === 3;
  const detalhes: string[] = [];
  for (const e of esperado) {
    const p = byCode.get(e.code);
    const linha = p
      ? `${e.code}: price=${p.priceCents} credits=${p.credits} bonus=${p.bonusCredits}`
      : `${e.code}: AUSENTE`;
    detalhes.push(linha);
    if (!p) { ok = false; continue; }
    if (p.priceCents !== e.priceCents || p.credits !== e.credits || p.bonusCredits !== e.bonusCredits) ok = false;
  }
  assertOk('pacotes: p50/p200/p500 com preco e bonus corretos', ok,
    `HTTP ${res.status}, ${detalhes.join(' | ')}, balance=${j.balance}`);
}

/**
 * Item 4: recoverStale end-to-end com worker VIVO.
 * Run QA em 'running' há 10 min + reserva aberta; worker --once com
 * PROFANUS_WORKER_STALE_MIN=1 deve devolver os créditos e marcar error.
 * O run 'running' da demo é blindado (started_at guardado/restaurado).
 */
async function stageRecoverStale(): Promise<void> {
  const demo = await pool.connect();
  let runDemo: string | null = null;
  let startedDemo: string | null = null;
  try {
    const demoOrg = (await demo.query(`SELECT id FROM orgs WHERE slug = 'demo-conselho'`)).rows[0].id;
    await demo.query(`SELECT set_config('app.org_id', $1, false)`, [demoOrg]);
    const demoRun = (await demo.query(
      `SELECT id::text AS id, started_at::text AS started_at FROM runs WHERE org_id = $1::uuid AND state = 'running' ORDER BY started_at LIMIT 1`,
      [demoOrg],
    )).rows[0];
    if (demoRun) { runDemo = demoRun.id; startedDemo = demoRun.started_at; }

    if (runDemo && startedDemo) {
      await demo.query(`UPDATE runs SET started_at = now() WHERE id = $1::uuid`, [runDemo]);
      console.log(`blindagem: run demo ${runDemo.slice(0, 8)} com started_at fresco (era ${startedDemo})`);
    }

    try {
      // Runs dos estágios 1-2 (criados via HTTP, uuid aleatório, state pending)
      // saem da fila: o worker --once não pode reclamá-los no lugar do órfão.
      await qaTx(async (tx) => {
        await tx.execute(sql`DELETE FROM credit_transactions WHERE org_id = ${QA_ORG}::uuid AND reference IN (SELECT id::text FROM runs WHERE org_id = ${QA_ORG}::uuid)`);
        await tx.execute(sql`DELETE FROM idempotency_keys WHERE org_id = ${QA_ORG}::uuid`);
        await tx.execute(sql`DELETE FROM runs WHERE org_id = ${QA_ORG}::uuid`);
      });

      // Run QA órfão: claimed e o worker morreu — 'running' há 10 min, reserva aberta.
      const runId = `${RUN_PREFIX}1`;
      await qaTx(async (tx) => {
        await tx.execute(sql`
          INSERT INTO runs (id, org_id, asset_id, state, started_at, counters)
          VALUES (${runId}::uuid, ${QA_ORG}::uuid, ${QA_ASSET}::uuid, 'running', now() - interval '600 seconds', '{}')`);
      });
      await qaTx((tx) => reserveForRun(tx, QA_ORG, runId, 'standard'));
      const antes = await balance();
      assertOk('recover: run orfao criado com reserva aberta', antes === 950,
        `wallet pos-reserva=${antes} (965-15), run=${runId.slice(0, 8)} em 'running' ha 10 min`);

      const proc = spawnSync(process.execPath, ['../worker/index.mjs', '--once'], {
        cwd: process.cwd(),
        env: { ...process.env, PROFANUS_WORKER_STALE_MIN: '1', PROFANUS_ENGINE_REMOTE: 'offline' },
        encoding: 'utf8',
        timeout: 60000,
      });
      const recovers = proc.stdout.split('\n')
        .filter((l) => l.includes('run.stale_recovered'))
        .map((l) => { try { return JSON.parse(l); } catch { return null; } })
        .filter((r) => r?.runId === runId);
      assertOk('recover: worker --once rodou e recuperou o orfao',
        proc.status === 0 && recovers.length === 1,
        `exit=${proc.status}, run.stale_recovered=${recovers.length} | stdout: ${proc.stdout.split('\n').filter((l) => l.includes('"level":"error"') || l.includes('"level":"warn"')).slice(0, 4).join(' | ').slice(0, 400) || proc.stdout.slice(-400)} | stderr: ${proc.stderr.slice(0, 200) || 'vazio'}`);

      const estado = await qaTx((tx) => tx.execute(
        sql`SELECT state, counters->>'worker_lost' AS lost FROM runs WHERE id = ${runId}::uuid`));
      const refund = await qaTx((tx) => tx.execute(
        sql`SELECT count(*)::int AS n FROM credit_transactions WHERE reference = ${runId} AND kind = 'refund'`));
      const reserva = await qaTx((tx) => tx.execute(
        sql`SELECT state FROM credit_reservations WHERE run_id = ${runId}::uuid`));
      assertOk('recover: run error + refund na mesma transacao',
        firstRow(estado).state === 'error' && firstRow(estado).lost === '1'
        && Number(firstRow(refund).n) === 1 && (await balance()) === 965,
        `state=${firstRow(estado).state}, worker_lost=${firstRow(estado).lost}, refunds=${firstRow(refund).n}, wallet=${await balance()}, reserva=${firstRow(reserva).state}`);
    } finally {
      // Blindagem reversa: demo volta ao started_at exato de origem.
      if (runDemo && startedDemo) {
        await demo.query(`UPDATE runs SET started_at = $2::timestamptz WHERE id = $1::uuid`, [runDemo, startedDemo]);
        console.log(`blindagem reversa: run demo ${runDemo.slice(0, 8)} restaurado`);
      }
    }

    if (runDemo) {
      const depois = (await demo.query(`SELECT state, started_at::text AS started_at FROM runs WHERE id = $1::uuid`, [runDemo])).rows[0];
      assertOk('recover: run da demo intocado (running, started_at original)',
        depois.state === 'running' && depois.started_at === startedDemo,
        `state=${depois.state}, started_at=${depois.started_at === startedDemo ? 'original' : depois.started_at}`);
      const walletDemo = (await demo.query(
        `SELECT w.balance FROM credit_wallets w JOIN orgs o ON o.id = w.org_id WHERE o.slug = 'demo-conselho'`)).rows[0];
      assertOk('recover: carteira da demo intocada', Number(walletDemo.balance) === 70, `saldo=${walletDemo.balance}`);
    }
  } finally {
    demo.release();
  }
}

/* --------------------------------------------------------------- main */

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL em falta');
  let runId1 = '';
  try {
    await setupFixture();
    const login = await http('POST', '/api/auth/login', { email: QA_EMAIL, password: QA_PASSWORD });
    const setCookie = login.headers.get('set-cookie') ?? '';
    sessToken = /__Host-sess=([^;]+)/.exec(setCookie)?.[1] ?? '';
    assertOk('login do user QA', login.status === 200 && sessToken !== '', `HTTP ${login.status}`);

    runId1 = await stageIdempotencia();
    await stageRateLimit();
    await stagePacotes();
    await stageRecoverStale();
  } finally {
    await teardownFixture();
    const saldo = await demoWallet();
    console.log(`\nEstado final: carteira demo = ${saldo} (esperado 70); fixtures QA apagadas.`);
  }

  const fails = results.filter((r) => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} provas passaram${fails.length ? ' — FALHAS: ' + fails.map((f) => f.step).join(', ') : ''}`);
  await pool.end();
  process.exit(fails.length ? 1 : 0);
}

await main();
