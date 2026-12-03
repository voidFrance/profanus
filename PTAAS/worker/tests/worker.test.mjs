// Worker real (index.mjs --once) contra Postgres EFÉMERO, motor falso e callback falso.
// Corre: cd PTAAS/app && eval "$(scripts/ephemeral-pg.sh)" && node scripts/migrate.mjs \
//        && cd ../worker && node --test tests/
// Nunca usa app/.env nem o contentor profanus-pg: sem DATABASE_URL os testes de BD saltam.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER = path.resolve(HERE, '..', 'index.mjs');
const APP_DIR = path.resolve(HERE, '..', '..', 'app');
const SECRET = 'test-secret-0123456789abcdef';
const DB_URL = process.env.DATABASE_URL;
const NO_DB = DB_URL ? false : 'DATABASE_URL (Postgres efémero) não definido';

const sha256 = (v) => crypto.createHash('sha256').update(v, 'utf8').digest('hex');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-worker-test-'));

let pool;
before(async () => {
  if (NO_DB) return;
  const { Pool } = createRequire(path.join(APP_DIR, 'package.json'))('pg');
  pool = new Pool({ connectionString: DB_URL, max: 4 });
});
after(async () => {
  await pool?.end();
  fs.rmSync(tmp, { recursive: true, force: true });
});

/* ------------------------------------------------------------ callback falso */

/** Servidor que verifica a assinatura A2 e regista cada pedido. */
function startCallback({ onRequest } = {}) {
  const requests = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const ts = String(req.headers['x-prof-ts'] ?? '');
      const nonce = String(req.headers['x-prof-nonce'] ?? '');
      const sig = String(req.headers['x-prof-sig'] ?? '');
      const expected = crypto.createHmac('sha256', SECRET).update(`${ts}.${nonce}.${body}`).digest('hex');
      const json = JSON.parse(body);
      const entry = {
        ts,
        nonce,
        sigValid: sig === expected,
        nonceValid:
          nonce === sha256(`${json.runId}|${json.stage}|${json.seq}|${sha256(body)}`),
        json,
        attempt: requests.filter((r) => r.nonce === nonce).length + 1,
      };
      requests.push(entry);
      const reply = (await onRequest?.(entry, requests)) ?? { status: 200, body: { ok: true } };
      res.writeHead(reply.status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body ?? {}));
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({
        requests,
        url: `http://127.0.0.1:${server.address().port}/api/internal/run-callback`,
        close: () => new Promise((r) => server.close(r)),
      }),
    );
  });
}

/* -------------------------------------------------------------- motor falso */

/**
 * Executável que faz de `python3`: ignora `-m profanus run`, lê --out/--scope-sha256,
 * regista a chamada e escreve run.json/evidence.json com os status pedidos.
 */
function fakeEngine(name, { stages = { recon: 'ok', scan: 'ok' }, exit = 0, scopeSha = null, evidenceFiles = 1 } = {}) {
  const dir = path.join(tmp, `engine-${name}`);
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, 'spawned.log');
  const file = path.join(dir, 'fake-python');
  const cfg = JSON.stringify({ stages, exit, scopeSha, evidenceFiles, marker });
  fs.writeFileSync(
    file,
    `#!${process.execPath}
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cfg = ${cfg};
const a = process.argv.slice(2);
const val = (k) => a[a.indexOf(k) + 1];
fs.appendFileSync(cfg.marker, JSON.stringify({ args: a }) + '\\n');
const out = val('--out');
const stages = {};
for (const [n, status] of Object.entries(cfg.stages)) {
  stages[n] = { status, errors: status === 'ok' ? [] : ['x'], observations: [], candidates: [], coverage: [], seconds: 0.1 };
}
const files = [];
for (let i = 0; i < cfg.evidenceFiles; i++) {
  const p = path.join(out, 'ev' + i + '.txt');
  fs.writeFileSync(p, 'evidence ' + i);
  files.push({ path: p, sha256: crypto.createHash('sha256').update('evidence ' + i).digest('hex') });
}
fs.writeFileSync(path.join(out, 'run.json'), JSON.stringify({ stages, findings: [], scope_sha256: cfg.scopeSha || val('--scope-sha256') }));
fs.writeFileSync(path.join(out, 'evidence.json'), JSON.stringify({ files }));
process.exit(cfg.exit);
`,
    { mode: 0o755 },
  );
  const spawns = () =>
    fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { file, spawns };
}

/* ------------------------------------------------------------------- seed */

async function seedRun({ mode = 'live', authorized = false, reserve = 10, scope = true } = {}) {
  const slug = `t${crypto.randomBytes(5).toString('hex')}`;
  const org = (await pool.query('INSERT INTO orgs (name, slug) VALUES ($1,$1) RETURNING id', [slug])).rows[0].id;
  const asset = (
    await pool.query(
      `INSERT INTO assets (org_id, kind, value, verify_token, verified_at, verified_channel, verification_expires_at)
       VALUES ($1,'domain',$2,'tok', now(), 'dns_txt', now() + interval '1 day') RETURNING id`,
      [org, `${slug}.example.com`],
    )
  ).rows[0].id;
  let authId = null;
  if (authorized) {
    authId = (
      await pool.query(
        `INSERT INTO authorizations (org_id, asset_id, signed_by_name, signed_by_role, signed_by_email,
                                     pdf_sha256, window_from, window_to)
         VALUES ($1,$2,'T','owner','t@example.com','${'a'.repeat(64)}', now() - interval '1 hour', now() + interval '1 day')
         RETURNING id`,
        [org, asset],
      )
    ).rows[0].id;
  }
  const canonical = JSON.stringify({ v: 1, mode, target: `${slug}.example.com` });
  const runId = (
    await pool.query(
      `INSERT INTO runs (org_id, asset_id, state, mode, authorization_id, scope_canonical, scope_sha256)
       VALUES ($1,$2,'pending',$3,$4,$5,$6) RETURNING id`,
      [org, asset, mode, authId, scope ? canonical : null, scope ? sha256(canonical) : null],
    )
  ).rows[0].id;
  if (reserve > 0) {
    await pool.query('INSERT INTO credit_wallets (org_id, balance) VALUES ($1, 0)', [org]);
    await pool.query('INSERT INTO credit_reservations (org_id, run_id, amount) VALUES ($1,$2,$3)', [org, runId, reserve]);
  }
  return { org, asset, authId, runId, sha: sha256(canonical) };
}

const runRow = async (id) => (await pool.query('SELECT * FROM runs WHERE id = $1', [id])).rows[0];
const balance = async (org) => (await pool.query('SELECT balance FROM credit_wallets WHERE org_id = $1', [org])).rows[0]?.balance;

/** Corre o worker real uma vez (--once). */
function runWorker(env) {
  return new Promise((resolve) => {
    const evidenceDir = path.join(tmp, `ev-${crypto.randomBytes(4).toString('hex')}`);
    const child = spawn(process.execPath, [WORKER, '--once'], {
      env: {
        PATH: process.env.PATH,
        HOME: tmp,
        DATABASE_URL: DB_URL ?? 'postgres://invalid',
        PROFANUS_HMAC: SECRET,
        PROFANUS_WORKER_ENV_FILE: path.join(tmp, 'nao-existe.env'),
        PROFANUS_EVIDENCE_DIR: evidenceDir,
        PROFANUS_WORKER_CONCURRENCY: '1',
        PROFANUS_WORKER_STALE_MIN: '0',
        PROFANUS_WORKER_POLL_MS: '100',
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (c) => (output += c));
    child.stderr.on('data', (c) => (output += c));
    const timer = setTimeout(() => child.kill('SIGKILL'), 60000);
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ code, output, evidenceDir });
    });
  });
}

const live = (engine, cb, extra = {}) => ({
  PROFANUS_PYTHON: engine.file,
  PROFANUS_CALLBACK_URL: cb.url,
  PROFANUS_ENGINE_REMOTE: 'tisme',
  ...extra,
});

/* ------------------------------------------------------------------ testes */

test('produção sem PROFANUS_ENGINE_REMOTE recusa arrancar', async () => {
  const r = await runWorker({ NODE_ENV: 'production' });
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /PROFANUS_ENGINE_REMOTE em falta/);
});

test('produção com offline sem PROFANUS_ALLOW_FIXTURE_RUNS recusa arrancar', async () => {
  const r = await runWorker({ NODE_ENV: 'production', PROFANUS_ENGINE_REMOTE: 'offline' });
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /PROFANUS_ALLOW_FIXTURE_RUNS/);
});

test('produção sem PROFANUS_EVIDENCE_DIR recusa arrancar', async () => {
  const r = await runWorker({ NODE_ENV: 'production', PROFANUS_ENGINE_REMOTE: 'tisme', PROFANUS_EVIDENCE_DIR: '' });
  assert.equal(r.code, 2, r.output);
  assert.match(r.output, /PROFANUS_EVIDENCE_DIR em falta/);
});

test('portão não-ok no claim: sem spawn, run em error, gate_<code>=1 e reembolso', { skip: NO_DB }, async () => {
  const seed = await seedRun({ authorized: true });
  await pool.query('UPDATE authorizations SET revoked_at = now() WHERE id = $1', [seed.authId]);
  const engine = fakeEngine('gate-claim');
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  const run = await runRow(seed.runId);
  assert.equal(run.state, 'error');
  assert.equal(run.counters.gate_authorization_revoked, 1);
  assert.equal(engine.spawns().length, 0);
  assert.equal(cb.requests.length, 0);
  assert.equal(await balance(seed.org), 10, 'reserva devolvida');
});

test('portão não-ok em run fixture: error sem reembolso', { skip: NO_DB }, async () => {
  const seed = await seedRun({ mode: 'fixture', authorized: true, reserve: 0 });
  await pool.query('UPDATE authorizations SET revoked_at = now() WHERE id = $1', [seed.authId]);
  const engine = fakeEngine('gate-fixture');
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal((await runRow(seed.runId)).state, 'error');
  assert.equal(engine.spawns().length, 0);
});

test('revogação entre claim e spawn: sem spawn', { skip: NO_DB }, async () => {
  const seed = await seedRun({ authorized: true });
  const engine = fakeEngine('gate-spawn');
  // O portão só falha DEPOIS do claim: um trigger revoga quando o run vira running.
  await pool.query(`
    CREATE OR REPLACE FUNCTION pf_test_revoke() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      UPDATE authorizations SET revoked_at = now() WHERE id = NEW.authorization_id;
      RETURN NEW;
    END $$`);
  await pool.query(`CREATE TRIGGER pf_test_revoke_trg AFTER UPDATE OF state ON runs
                    FOR EACH ROW WHEN (NEW.state = 'running' AND NEW.id = '${seed.runId}')
                    EXECUTE FUNCTION pf_test_revoke()`);
  const cb = await startCallback();
  try {
    const r = await runWorker(live(engine, cb));
    assert.equal(r.code, 0, r.output);
  } finally {
    await pool.query('DROP TRIGGER pf_test_revoke_trg ON runs');
    await cb.close();
  }
  assert.equal(engine.spawns().length, 0, 'motor não pode arrancar');
  const finals = cb.requests.filter((q) => q.json.final);
  assert.equal(finals.length, 1);
  assert.equal(finals[0].json.state, 'error');
  assert.equal(finals[0].json.counters.gate_authorization_revoked, 1);
  assert.ok(cb.requests.every((q) => q.sigValid && q.nonceValid));
});

test('callbacks no mesmo segundo têm nonces distintos e assinatura A2 válida', { skip: NO_DB }, async () => {
  const seed = await seedRun();
  const engine = fakeEngine('nonces', { stages: { recon: 'ok', scan: 'ok', report: 'ok' } });
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal(cb.requests.length, 3);
  assert.ok(cb.requests.every((q) => q.sigValid), 'sig = HMAC(ts.nonce.body)');
  assert.ok(cb.requests.every((q) => q.nonceValid), 'nonce = sha256(run|stage|seq|sha256(body))');
  assert.equal(new Set(cb.requests.map((q) => q.nonce)).size, 3);
  assert.deepEqual(cb.requests.map((q) => q.json.seq), [0, 1, 2]);
  assert.equal(new Set(cb.requests.map((q) => q.ts)).size < 3, true, 'pelo menos dois no mesmo segundo');
  assert.equal(cb.requests[0].json.runId, seed.runId);
});

test('retry reaproveita o nonce', { skip: NO_DB }, async () => {
  await seedRun();
  const engine = fakeEngine('retry', { stages: { recon: 'ok' } });
  const cb = await startCallback({
    onRequest: (entry) => (entry.attempt === 1 ? { status: 503, body: { error: 'busy' } } : undefined),
  });
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal(cb.requests.length, 2);
  assert.equal(cb.requests[0].nonce, cb.requests[1].nonce);
  assert.ok(cb.requests.every((q) => q.sigValid));
});

test('evidência gravada antes do callback final; final leva evidenceCount/exit/sha/phases', { skip: NO_DB }, async () => {
  const seed = await seedRun();
  const engine = fakeEngine('evidence', { stages: { recon: 'ok', scan: 'degraded' }, evidenceFiles: 2 });
  const seen = [];
  const cb = await startCallback({
    onRequest: async (entry) => {
      const n = (await pool.query('SELECT count(*)::int AS n FROM evidence WHERE run_id = $1', [seed.runId])).rows[0].n;
      seen.push({ final: entry.json.final, rows: n });
    },
  });
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  const final = cb.requests.at(-1).json;
  assert.equal(final.final, true);
  assert.equal(seen.find((s) => s.final).rows, 2, 'linhas existem quando o final chega');
  assert.equal(final.evidenceCount, 2);
  assert.equal(final.engineExitCode, 0);
  assert.equal(final.scopeSha256, seed.sha);
  assert.deepEqual(final.phases, [
    { name: 'recon', status: 'ok' },
    { name: 'scan', status: 'degraded' },
  ]);
  // degraded => fase 'done' + counter degraded=1 (não 'error').
  assert.equal(final.state, 'done');
  assert.equal(final.counters.degraded, 1);
  const engineArgs = engine.spawns()[0].args;
  assert.equal(engineArgs[engineArgs.indexOf('--run-id') + 1], seed.runId);
  assert.equal(engineArgs[engineArgs.indexOf('--scope-sha256') + 1], seed.sha);
  const scopeFile = engineArgs[engineArgs.indexOf('--scope') + 1];
  assert.equal(sha256(fs.readFileSync(scopeFile, 'utf8')), seed.sha);
});

test('stage failed => fase error', { skip: NO_DB }, async () => {
  await seedRun();
  const engine = fakeEngine('failed', { stages: { recon: 'ok', scan: 'failed' }, exit: 6 });
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  const scan = cb.requests.find((q) => q.json.stage === 'scan').json;
  assert.equal(scan.state, 'error');
  assert.equal(scan.final, true);
  assert.equal(scan.engineExitCode, 6);
});

test('falha ao gravar evidência => estado final error', { skip: NO_DB }, async () => {
  await seedRun();
  const engine = fakeEngine('persist-fail', { stages: { recon: 'ok' } });
  // Falha só o INSERT em evidence: trigger que levanta exceção.
  await pool.query(`CREATE OR REPLACE FUNCTION pf_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$
                    BEGIN RAISE EXCEPTION 'pf_test_fail'; END $$`);
  await pool.query('CREATE TRIGGER pf_test_fail_trg BEFORE INSERT ON evidence FOR EACH ROW EXECUTE FUNCTION pf_test_fail()');
  const cb = await startCallback();
  try {
    const r = await runWorker(live(engine, cb));
    assert.equal(r.code, 0, r.output);
  } finally {
    await pool.query('DROP TRIGGER pf_test_fail_trg ON evidence');
    await cb.close();
  }
  const final = cb.requests.at(-1).json;
  assert.equal(final.state, 'error');
  assert.equal(final.counters.evidence_persist_failed, 1);
});

test('409 evidence_incomplete é repetido', { skip: NO_DB }, async () => {
  await seedRun();
  const engine = fakeEngine('incomplete', { stages: { recon: 'ok' } });
  let first = true;
  const cb = await startCallback({
    onRequest: () => {
      if (!first) return undefined;
      first = false;
      return { status: 409, body: { ok: false, reason: 'evidence_incomplete' } };
    },
  });
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal(cb.requests.length, 2);
  assert.ok(cb.requests.every((q) => q.sigValid && q.nonceValid));
});

test('exit 4 => error com engine_exit_4', { skip: NO_DB }, async () => {
  const seed = await seedRun();
  const engine = fakeEngine('exit4', { exit: 4 });
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  const final = cb.requests.at(-1).json;
  assert.equal(final.final, true);
  assert.equal(final.state, 'error');
  assert.equal(final.counters.engine_exit_4, 1);
  assert.equal(final.engineExitCode, 4);
  assert.equal(final.evidenceCount, 0);
  assert.equal(cb.requests.filter((q) => q.json.stage !== 'worker').length, 0);
  assert.equal((await runRow(seed.runId)).state, 'running', 'o fecho é da rota de callback');
});

test('run live com motor offline => error, sem spawn', { skip: NO_DB }, async () => {
  await seedRun({ mode: 'live' });
  const engine = fakeEngine('offline-live');
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb, { PROFANUS_ENGINE_REMOTE: 'offline', PROFANUS_ALLOW_FIXTURE_RUNS: '1' }));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal(engine.spawns().length, 0);
  const final = cb.requests.at(-1).json;
  assert.equal(final.state, 'error');
  assert.equal(final.counters.offline_live_refused, 1);
});

test('run fixture com motor offline + PROFANUS_ALLOW_FIXTURE_RUNS=1 corre', { skip: NO_DB }, async () => {
  await seedRun({ mode: 'fixture', reserve: 0 });
  const engine = fakeEngine('offline-fixture', { stages: { recon: 'ok' } });
  const cb = await startCallback();
  const r = await runWorker(live(engine, cb, { PROFANUS_ENGINE_REMOTE: 'offline', PROFANUS_ALLOW_FIXTURE_RUNS: '1' }));
  await cb.close();
  assert.equal(r.code, 0, r.output);
  assert.equal(engine.spawns().length, 1);
  assert.equal(cb.requests.at(-1).json.state, 'done');
});

test('recover: done sem evidência => re-grava ou evidence_lost; prune de nonces > 7 dias', { skip: NO_DB }, async () => {
  const { recoverEvidence, pruneNonces } = await import('../recover.mjs');
  const evDir = path.join(tmp, 'recover-ev');
  const a = await seedRun({ reserve: 0 });
  const b = await seedRun({ reserve: 0 });
  await pool.query("UPDATE runs SET state = 'done', finished_at = now() WHERE id = ANY($1)", [[a.runId, b.runId]]);
  const dirA = path.join(evDir, a.runId);
  fs.mkdirSync(dirA, { recursive: true });
  fs.writeFileSync(path.join(dirA, 'x.txt'), 'x');
  fs.writeFileSync(path.join(dirA, 'evidence.json'), JSON.stringify({ files: [{ path: path.join(dirA, 'x.txt') }] }));
  const persist = async (orgId, runId, runDir, files) => {
    const res = await pool.query(
      'INSERT INTO evidence (org_id, run_id, path, sha256) VALUES ($1,$2,$3,$4)',
      [orgId, runId, files[0].path, sha256('x')],
    );
    return res.rowCount;
  };
  const out = await recoverEvidence(pool, async () => [a.org, b.org], evDir, {
    persist,
    readManifest: (f) => JSON.parse(fs.readFileSync(f, 'utf8')),
  });
  assert.deepEqual(out, { repersisted: 1, lost: 1 });
  assert.equal((await runRow(b.runId)).counters.evidence_lost, 1);
  assert.equal((await runRow(b.runId)).state, 'done');

  await pool.query("INSERT INTO hmac_nonces (nonce, route, body_sha256, created_at) VALUES ('old','r','b', now() - interval '8 days'), ('new','r','b', now())");
  assert.ok((await pruneNonces(pool)) >= 1);
  const left = (await pool.query("SELECT nonce FROM hmac_nonces WHERE nonce IN ('old','new')")).rows.map((r) => r.nonce);
  assert.deepEqual(left, ['new']);
});
