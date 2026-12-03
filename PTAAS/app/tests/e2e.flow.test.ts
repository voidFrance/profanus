/**
 * W09 — fluxo real de ponta a ponta contra um servidor já a correr.
 *
 *   BASE_URL=http://127.0.0.1:3210 node --test tests/e2e.flow.test.ts
 *
 * Percorre: registo -> login -> alvo -> prova de posse -> run -> worker --once ->
 * run done -> achados -> download do relatório .md. Sem BASE_URL faz skip com a
 * razão impressa (é o que acontece na primeira fase do ci.sh, antes do build).
 *
 * fetch (cookie jar manual), child_process para o worker, fs para provas; db/client
 * só para a fixture de posse+autorização (F1), já que `.invalid` não prova por rede.
 * O worker corre com PROFANUS_ENGINE_REMOTE=offline (fixtures, sem rede).
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const APP_DIR = path.resolve(import.meta.dirname, '..');
const REPO_DIR = path.resolve(APP_DIR, '..');
const BASE_URL = (process.env.BASE_URL ?? process.env.E2E_BASE_URL ?? '').replace(/\/+$/, '');
const ARTIFACT_DIR = process.env.E2E_ARTIFACTS_DIR ?? '/tmp/opencode';
const EVIDENCE_DIR = path.resolve(
  process.env.PROFANUS_EVIDENCE_DIR ?? path.join(REPO_DIR, 'ev', 'runs'),
);
const WORKER = path.join(REPO_DIR, 'worker', 'index.mjs');

const EMAIL = `w09-e2e-${Date.now().toString(36)}@profanus.test`;
const PASSWORD = 'W09E2eProfanus2026!';
const ORG_NAME = `W09 E2E ${Date.now().toString(36)}`;

const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const jar = new Map<string, string>();
/** Fecha o pool do db/client se a fixture o abriu (senão o processo do teste não sai). */
let closePool: (() => Promise<void>) | null = null;

type Json = Record<string, unknown>;

function envFromFile(key: string): string | undefined {
  try {
    const raw = fs.readFileSync(path.join(APP_DIR, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
      if (match && match[1] === key) return match[2]!.trim();
    }
  } catch {
    // sem .env: o ambiente tem de trazer os valores
  }
  return undefined;
}

function storeCookies(res: Response): void {
  const headers = res.headers as Headers & { getSetCookie?: () => string[] };
  const raw = typeof headers.getSetCookie === 'function' ? headers.getSetCookie() : [];
  for (const line of raw) {
    const pair = line.split(';', 1)[0] ?? '';
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

function cookieHeader(): string {
  return [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

async function call(
  route: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
): Promise<{ res: Response; text: string; json: Json | null }> {
  const method = init.method ?? 'GET';
  const headers: Record<string, string> = {
    'user-agent': BROWSER_UA,
    'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8',
    'sec-ch-ua': '"Chromium";v="131", "Not_A Brand";v="24"',
    accept: 'application/json',
    ...init.headers,
  };
  if (method !== 'GET' && method !== 'HEAD') {
    headers.origin = BASE_URL;
    headers['sec-fetch-site'] = 'same-origin';
  }
  if (jar.size > 0) headers.cookie = cookieHeader();
  if (init.body !== undefined) headers['content-type'] = 'application/json';

  const requestInit: RequestInit = {
    method,
    headers,
    redirect: 'manual',
    signal: AbortSignal.timeout(30_000),
  };
  if (init.body !== undefined) requestInit.body = JSON.stringify(init.body);
  const res = await fetch(`${BASE_URL}${route}`, requestInit);
  storeCookies(res);
  const text = await res.text();
  let json: Json | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) json = parsed as Json;
  } catch {
    // resposta não-JSON (relatório .md, erro de página)
  }
  return { res, text, json };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runWorkerOnce(extraEnv: Record<string, string>): Promise<{
  code: number | null;
  stdout: string;
  stderr: string;
}> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WORKER, '--once'], {
      cwd: REPO_DIR,
      env: {
        ...process.env,
        ...extraEnv,
        PROFANUS_ENGINE_REMOTE: 'offline',
        PROFANUS_ALLOW_FIXTURE_RUNS: '1',
        PROFANUS_EVIDENCE_DIR: EVIDENCE_DIR,
        PROFANUS_WORKER_CONCURRENCY: '1',
        PROFANUS_WORKER_ONCE_MAX: '50',
        PROFANUS_WORKER_POLL_MS: '250',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk: string) => {
      stderr += chunk;
    });
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

test(
  'fluxo HTTP: registo -> login -> alvo -> run -> worker -> achado -> .md',
  {
    timeout: 240_000,
    skip: !BASE_URL
      ? 'BASE_URL não definido (este ficheiro corre no smoke do ci.sh, depois do next start)'
      : false,
  },
  async (t) => {
    if (!fs.existsSync(WORKER)) {
      t.skip(`worker em falta: ${WORKER} (tarefa W04 não integrada)`);
      return;
    }

    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

    // 0. Servidor de pé.
    const health = await call('/api/healthz');
    assert.equal(health.res.status, 200, `healthz ${health.res.status}: ${health.text.slice(0, 200)}`);
    console.log(`[e2e] healthz 200 em ${BASE_URL}`);

    // 1. Registo: 202 uniforme; a conta nasce na confirmação do e-mail.
    const { currentTerms } = (await import('../lib/consent.ts')) as typeof import('../lib/consent');
    const [terms, privacy] = await Promise.all([
      currentTerms('terms'),
      currentTerms('privacy'),
    ]);
    const register = await call('/api/auth/register', {
      method: 'POST',
      body: {
        email: EMAIL,
        orgName: ORG_NAME,
        acceptedTerms: terms.version,
        acceptedPrivacy: privacy.version,
      },
    });
    if (register.res.status === 404) {
      t.skip('POST /api/auth/register ausente (404) — auth de outra wave não integrada');
      return;
    }
    assert.equal(register.res.status, 202, `registo ${register.res.status}: ${register.text.slice(0, 300)}`);
    assert.equal(jar.has('__Host-sess'), false, 'cadastro não pode abrir sessão');

    const dbUrl = process.env.DATABASE_URL ?? envFromFile('DATABASE_URL');
    if (dbUrl) process.env.DATABASE_URL = dbUrl;
    const helpers = (await import('./registration-helper.ts')) as typeof import('./registration-helper');
    const { setupToken } = await helpers.completeRegistrationForTest(EMAIL);
    const setup = await call('/api/auth/password-reset/confirm', {
      method: 'POST',
      body: { token: setupToken, password: PASSWORD },
    });
    assert.equal(setup.res.status, 200, `definir senha ${setup.res.status}: ${setup.text.slice(0, 300)}`);
    console.log(`[e2e] registo confirmado e senha definida ${EMAIL}`);

    // 2. Login com a senha definida no passo anterior.
    const login = await call('/api/auth/login', {
      method: 'POST',
      body: { email: EMAIL, password: PASSWORD },
    });
    assert.equal(login.res.status, 200, `login ${login.res.status}: ${login.text.slice(0, 300)}`);
    assert.ok(jar.has('__Host-sess'), 'login não devolveu __Host-sess');
    assert.equal(login.res.headers.get('cache-control'), 'no-store');

    const session = await call('/api/auth/session');
    assert.equal(session.res.status, 200);
    assert.equal((session.json?.user as Json | undefined)?.email, EMAIL);
    console.log('[e2e] login 200 + sessão confirmada');

    // 3. Criar alvo. `.invalid` é TLD reservado: a prova de posse falha sem tocar em rede real.
    const domain = `w09-${Date.now().toString(36)}.invalid`;
    const asset = await call('/api/assets', {
      method: 'POST',
      headers: { 'idempotency-key': `w09-asset-${Date.now()}` },
      body: { kind: 'domain', value: domain },
    });
    assert.equal(asset.res.status, 201, `asset ${asset.res.status}: ${asset.text.slice(0, 300)}`);
    const assetId = String((asset.json?.asset as Json | undefined)?.id ?? '');
    assert.match(assetId, /^[0-9a-f-]{36}$/i);
    console.log(`[e2e] alvo 201 ${domain} (${assetId})`);

    // 4. Prova de posse: sem DNS não há como provar. 200 pending é o resultado correto.
    const verify = await call(`/api/assets/${assetId}/verify`, { method: 'POST' });
    assert.ok(
      verify.res.status === 200 || verify.res.status === 409,
      `verify ${verify.res.status}: ${verify.text.slice(0, 300)}`,
    );
    if (verify.res.status === 200) {
      assert.equal((verify.json as Json | null)?.state, 'pending');
    }
    console.log(`[e2e] posse ${verify.res.status} state=${String((verify.json as Json | null)?.state ?? 'n/a')}`);

    // 4b. Portão F1 (PROFANUS_REQUIRE_AUTHORIZATION): posse válida + autorização
    //     vigente como fixture, dentro do tenant (RLS). Evidência rotulada `fixture`.
    const databaseUrl = process.env.DATABASE_URL ?? envFromFile('DATABASE_URL');
    assert.ok(databaseUrl, 'DATABASE_URL ausente para a fixture de posse e para o worker');
    process.env.DATABASE_URL ??= databaseUrl;
    const orgId = String((session.json?.user as Json | undefined)?.orgId ?? '');
    assert.match(orgId, /^[0-9a-f-]{36}$/i, 'sessão sem user.orgId');
    const { withTenant, pool } = (await import('../db/client.ts')) as typeof import('../db/client');
    const { sql } = await import('drizzle-orm');
    closePool = () => pool.end();
    await withTenant(orgId, async (tx) => {
      await tx.execute(sql`
        UPDATE assets
           SET verified_at = now(), verified_channel = 'well_known',
               verified_evidence = ${JSON.stringify({ fixture: 'tests/e2e.flow.test.ts' })}::jsonb,
               verification_expires_at = now() + interval '7 days'
         WHERE id = ${assetId}::uuid`);
      await tx.execute(sql`
        INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_doc,
                                    signed_by_email, pdf_sha256, window_from, window_to)
        VALUES (${orgId}::uuid, ${assetId}::uuid, 'E2E W09', 'QA', '00000000000191',
                ${EMAIL}, ${'0'.repeat(64)}, now() - interval '1 hour', now() + interval '1 day')`);
      // O registo cria org e sessão, não carteira: um cliente compra créditos antes de
      // varrer. Sem esta linha o run morre em 402 (insufficient_credits), não no portão.
      await tx.execute(sql`
        INSERT INTO credit_wallets (org_id, balance) VALUES (${orgId}::uuid, 100)
        ON CONFLICT (org_id) DO UPDATE SET balance = GREATEST(credit_wallets.balance, 100)`);
    });
    console.log('[e2e] posse + autorização (fixture) gravadas');

    // 5. Cliente pede o run (202); o operador interno cria o run (201).
    const run = await call('/api/runs', {
      method: 'POST',
      headers: { 'idempotency-key': `w09-run-${Date.now()}` },
      body: { assetId },
    });
    assert.equal(run.res.status, 202, `run ${run.res.status}: ${run.text.slice(0, 300)}`);
    const requestId = String(run.json?.requestId ?? '');
    assert.match(requestId, /^[0-9a-f-]{36}$/i);

    const operatorHmac = process.env.PROFANUS_HMAC ?? envFromFile('PROFANUS_HMAC');
    assert.ok(operatorHmac, 'PROFANUS_HMAC ausente para o operador');
    const { sign } = (await import('../lib/hmac.ts')) as typeof import('../lib/hmac');
    const opPayload = { orgId, requestId, operator: 'e2e', mode: 'fixture' };
    const opBody = JSON.stringify(opPayload);
    const nonce = `e2e-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const ts = Math.floor(Date.now() / 1000);
    const fulfilled = await call('/api/internal/operator/runs', {
      method: 'POST',
      headers: {
        'x-prof-ts': String(ts),
        'x-prof-nonce': nonce,
        'x-prof-sig': sign(opBody, ts, nonce, operatorHmac),
      },
      body: opPayload,
    });
    assert.equal(fulfilled.res.status, 201, `operador ${fulfilled.res.status}: ${fulfilled.text.slice(0, 300)}`);
    const runId = String(fulfilled.json?.runId ?? '');
    assert.match(runId, /^[0-9a-f-]{36}$/i);
    console.log(`[e2e] run 201 ${runId}`);

    // 6. Worker --once. A BD de dev tem um role com BYPASSRLS, por isso ele pode
    //    apanhar runs pendentes de outras orgs; repetir --once cobre a fila à frente.
    const hmac = process.env.PROFANUS_HMAC ?? envFromFile('PROFANUS_HMAC');
    assert.ok(hmac, 'PROFANUS_HMAC ausente para o worker');

    let detail: Json | null = null;
    let state = 'pending';
    let workerOutput = '';
    for (let attempt = 1; attempt <= 3 && state !== 'done'; attempt += 1) {
      const worker = await runWorkerOnce({
        DATABASE_URL: databaseUrl!,
        PROFANUS_HMAC: hmac!,
        PROFANUS_BASE_URL: BASE_URL,
      });
      workerOutput = `${worker.stdout}\n${worker.stderr}`;
      assert.equal(worker.code, 0, `worker saiu ${worker.code}\n${workerOutput.slice(-2000)}`);
      for (let i = 0; i < 40; i += 1) {
        const poll = await call(`/api/runs/${runId}`);
        assert.equal(poll.res.status, 200, `GET run ${poll.res.status}`);
        detail = (poll.json?.run as Json | undefined) ?? null;
        state = String(detail?.state ?? 'pending');
        if (state === 'done' || state === 'error') break;
        await sleep(500);
      }
      console.log(`[e2e] worker tentativa ${attempt}: state=${state}`);
    }
    assert.equal(state, 'done', `run não fechou done (state=${state})`);
    assert.equal(detail?.finishedAt !== null, true, 'run done sem finished_at');

    // 7. Achados do run e da org.
    const byRun = await call(`/api/findings?runId=${runId}&limit=100`);
    assert.equal(byRun.res.status, 200);
    const findings = (byRun.json?.findings as unknown[] | undefined) ?? [];
    assert.ok(findings.length >= 1, `run done mas ${findings.length} achados`);
    const first = findings[0] as Json;
    const firstFindingId = String(first.id ?? '');
    assert.ok(firstFindingId.length > 0);

    const all = await call('/api/findings?limit=100');
    assert.equal(all.res.status, 200);
    const allFindings = (all.json?.findings as unknown[] | undefined) ?? [];
    assert.ok(allFindings.length >= findings.length);
    assert.equal(all.res.headers.get('cache-control'), 'no-store');
    console.log(`[e2e] achados ${findings.length} (run) / ${allFindings.length} (org)`);

    const finding = await call(`/api/findings/${firstFindingId}`);
    assert.equal(finding.res.status, 200, `GET finding ${finding.res.status}`);

    // 8. Download do relatório .md.
    const report = await call(`/api/runs/${runId}/report`);
    if (report.res.status === 404) {
      t.skip('GET /api/runs/:id/report ausente (404) — relatório de outra wave não integrado');
      return;
    }
    assert.equal(report.res.status, 200, `relatório ${report.res.status}: ${report.text.slice(0, 300)}`);
    assert.match(report.res.headers.get('content-type') ?? '', /text\/markdown/);
    assert.match(report.res.headers.get('content-disposition') ?? '', /\.md"/);
    assert.match(report.text, /(?:^|\n)# /, 'relatório sem título markdown (front matter YAML + #)');
    assert.ok(report.text.includes(domain), 'relatório não menciona o alvo');

    const reportPath = path.join(ARTIFACT_DIR, `w09-report-${runId}.md`);
    fs.writeFileSync(reportPath, report.text, 'utf8');
    const sessionPath = path.join(ARTIFACT_DIR, 'w09-e2e-session.json');
    fs.writeFileSync(
      sessionPath,
      `${JSON.stringify(
        {
          baseUrl: BASE_URL,
          email: EMAIL,
          password: PASSWORD,
          orgName: ORG_NAME,
          assetId,
          runId,
          findingId: firstFindingId,
          reportPath,
          finishedAt: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    console.log(`[e2e] relatório 200 ${reportPath} (${report.text.length} bytes)`);
    console.log(`[e2e] sessão de QA em ${sessionPath}`);
  },
);

test.after(async () => {
  if (closePool) await closePool();
});
