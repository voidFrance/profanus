#!/usr/bin/env node
/**
 * Profanus worker — fila de runs (Postgres) → motor Python → callback HMAC.
 *
 * Regras que este ficheiro garante:
 *   1. Claim atómico: SELECT ... FOR UPDATE SKIP LOCKED, state pending → running.
 *   2. Motor invocado com spawn (sem shell), timeout global e log JSON por linha.
 *   3. O run nunca fica preso: falha do motor ou callback esgotado → state='error'.
 *   4. RLS respeitada: cada acesso a runs/assets/findings/evidence/phases abre uma
 *      transação e faz set_config('app.org_id', org, true), como db/client.ts.
 *   5. Só fala com localhost (callback); a BD vem de DATABASE_URL.
 *
 * Sem dependências novas: `pg` é carregado de <app>/node_modules via createRequire.
 */
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { pruneNonces, recoverEvidence, recoverStale, withOrg } from './recover.mjs';

const WORKER_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_DIR = path.resolve(WORKER_DIR, '..');
const CALLBACK_PATH = '/api/internal/run-callback';
const CALLBACK_MAX_ATTEMPTS = 5;
const CALLBACK_BACKOFF_BASE_MS = 500;
const ASSET_KINDS = new Set(['domain', 'ip', 'repo', 'image']);
const SEVERITIES = new Set(['critical', 'high', 'medium', 'low', 'info']);
const CONFIDENCES = new Set(['proved', 'version', 'info']);
const STAGE_ORDER = ['e0', 'e1', 'e2', 'e3', 'e4', 'e5'];
const MAX_FINDINGS = 500;
const MAX_JSON_BYTES = 64 * 1024 * 1024;

const activeChildren = new Set();
let stopping = false;

/* ------------------------------------------------------------------ util */

function isoNow() {
  return new Date().toISOString();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function jitter(maxMs) {
  return Math.floor(Math.random() * maxMs);
}

function round2(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function countOf(value) {
  return Array.isArray(value) ? value.length : 0;
}

function clampInt(raw, fallback, min, max) {
  const n = Number(raw);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function intEnv(name, fallback, min, max) {
  return clampInt(process.env[name], fallback, min, max);
}

function strEnv(name, fallback) {
  const value = process.env[name];
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
}

function log(level, event, fields = {}) {
  const record = { ts: isoNow(), level, event, ...fields };
  try {
    process.stdout.write(`${JSON.stringify(record)}\n`);
  } catch {
    // stdout fechado (shutdown): o log do run continua em disco.
  }
}

/** Carrega um .env sem dependências e sem sobrepor variáveis já definidas. */
function loadEnvFile(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch {
    return false;
  }
  for (const line of raw.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    const value = match[2].trim();
    if (process.env[key] !== undefined) continue;
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      process.env[key] = value.slice(1, -1);
    } else {
      process.env[key] = value;
    }
  }
  return true;
}

function assertLocalUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`PROFANUS_CALLBACK_URL inválido: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`PROFANUS_CALLBACK_URL tem de ser http(s): ${raw}`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error(`PROFANUS_CALLBACK_URL tem de apontar para localhost (recebido: ${host})`);
  }
  return url.toString();
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  // mkdir nao corrige diretorios pre-criados com modo frouxo.
  try {
    fs.chmodSync(dir, 0o700);
  } catch {
    // FS sem chmod (ou sem posse): o modo de criacao ainda vale para novos.
  }
}

function fileExists(file) {
  try {
    return fs.statSync(file).isFile();
  } catch {
    return false;
  }
}

function sha256File(file) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.allocUnsafe(64 * 1024);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (read <= 0) break;
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function isInsideDir(dir, candidate) {
  const relative = path.relative(path.resolve(dir), path.resolve(candidate));
  return relative !== '' && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** Abre ficheiro regular sem seguir symlinks e devolve { digest, bytes } atomicamente. */
function sha256AndSizeNoFollow(file) {
  const flags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0);
  const fd = fs.openSync(file, flags);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) return null;
    const hash = crypto.createHash('sha256');
    const buffer = Buffer.allocUnsafe(64 * 1024);
    for (;;) {
      const read = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (read <= 0) break;
      hash.update(buffer.subarray(0, read));
    }
    return { digest: hash.digest('hex'), bytes: stat.size };
  } finally {
    fs.closeSync(fd);
  }
}

/** Arquivo regular (sem symlink) cujo realpath continua dentro do run. */
function realFileInside(dir, candidate) {
  try {
    const lst = fs.lstatSync(candidate);
    if (!lst.isFile() || lst.isSymbolicLink()) return null;
    const root = fs.realpathSync(dir);
    const real = fs.realpathSync(candidate);
    return isInsideDir(root, real) ? real : null;
  } catch {
    return null;
  }
}

function readJsonFile(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile()) throw new Error(`${file} não é um ficheiro`);
  if (stat.size > MAX_JSON_BYTES) throw new Error(`${file} excede ${MAX_JSON_BYTES} bytes`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function text(value, max) {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

function stringList(value, maxItems = 32, maxLen = 64) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item === 'string' && item.length > 0)
    .slice(0, maxItems)
    .map((item) => item.slice(0, maxLen));
}

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ------------------------------------------------------------------ log */

/** Log do run: stdout JSON + <runDir>/worker.jsonl (uma linha JSON por evento). */
class RunLog {
  constructor(dir, runId) {
    this.runId = runId;
    this.dir = dir;
    this.file = path.join(dir, 'worker.jsonl');
    // Cria já com modo restrito: evidência de tenant não é pública.
    try {
      fs.closeSync(fs.openSync(this.file, 'a', 0o600));
    } catch {
      // sem ficheiro o stdout continua a registar
    }
  }

  write(level, event, fields = {}) {
    const record = { ts: isoNow(), level, event, runId: this.runId, ...fields };
    const line = `${JSON.stringify(record)}\n`;
    try {
      fs.appendFileSync(this.file, line);
    } catch {
      // disco cheio ou dir removido: o stdout continua a ser a fonte primária.
    }
    log(level, event, { runId: this.runId, ...fields });
  }
}

/* ------------------------------------------------------------- configuração */

function printUsage() {
  process.stdout.write(
    [
      'Uso: node worker/index.mjs [--once]',
      '',
      '  --once   processa a fila pendente e sai (CI/teste).',
      '',
      'Variáveis: ver worker/README.md.',
      '',
    ].join('\n'),
  );
}

function readConfig(argv) {
  let once = false;
  for (const arg of argv) {
    if (arg === '--once') once = true;
    else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  const appDir = path.resolve(strEnv('PROFANUS_APP_DIR', path.join(REPO_DIR, 'app')));
  const engineDir = path.resolve(strEnv('PROFANUS_ENGINE_DIR', path.join(REPO_DIR, 'engine')));
  const production = process.env.NODE_ENV === 'production';
  const evidenceRaw = strEnv('PROFANUS_EVIDENCE_DIR', '');
  if (production && !evidenceRaw) {
    throw new Error('PROFANUS_EVIDENCE_DIR em falta (obrigatório com NODE_ENV=production)');
  }
  const evidenceDir = path.resolve(evidenceRaw || path.join(REPO_DIR, 'ev', 'runs'));

  const databaseUrl = strEnv('DATABASE_URL', '');
  if (!databaseUrl) throw new Error('DATABASE_URL em falta (app/.env ou ambiente)');

  const hmacSecret = strEnv('PROFANUS_HMAC', '') || strEnv('PROFANUS_HMAC_SECRET', '');
  if (!hmacSecret) throw new Error('PROFANUS_HMAC em falta (app/.env ou ambiente)');
  if (production && hmacSecret.length < 32) {
    throw new Error('PROFANUS_HMAC demasiado curto (mínimo 32 caracteres em produção)');
  }

  const baseUrl = strEnv('PROFANUS_BASE_URL', 'http://127.0.0.1:3000');
  const callbackUrl = assertLocalUrl(
    strEnv(
      'PROFANUS_CALLBACK_URL',
      new URL(CALLBACK_PATH, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`).toString(),
    ),
  );

  const concurrency = intEnv('PROFANUS_WORKER_CONCURRENCY', 2, 1, 32);
  const pollMs = intEnv('PROFANUS_WORKER_POLL_MS', 2000, 100, 600000);
  const callbackTimeoutMs = intEnv('PROFANUS_WORKER_CALLBACK_TIMEOUT_MS', 10000, 1000, 120000);
  const shutdownGraceMs = intEnv('PROFANUS_WORKER_SHUTDOWN_GRACE_MS', 30000, 0, 600000);
  const staleMin = intEnv('PROFANUS_WORKER_STALE_MIN', 30, 0, 10080);
  const timeoutMs = intEnv('PROFANUS_ENGINE_TIMEOUT_MS', 16 * 60 * 1000, 1000, 24 * 60 * 60 * 1000);
  // O recover nunca pode fechar um run cujo motor ainda está dentro do timeout.
  const staleSec = staleMin === 0
    ? 0
    : Math.max(staleMin * 60, Math.ceil(timeoutMs / 1000) + 300);
  const onceMax = intEnv('PROFANUS_WORKER_ONCE_MAX', 1000, 1, 100000);
  const rps = Number(strEnv('PROFANUS_ENGINE_RPS', '5'));
  if (!Number.isFinite(rps) || rps <= 0) throw new Error('PROFANUS_ENGINE_RPS inválido');

  const stages = strEnv('PROFANUS_ENGINE_STAGES', STAGE_ORDER.join(','));
  if (!/^[a-z0-9_,]+$/i.test(stages)) throw new Error('PROFANUS_ENGINE_STAGES inválido');

  // D5: em produção não há default 'offline'; o valor tem de ser dito.
  const remote = strEnv('PROFANUS_ENGINE_REMOTE', production ? '' : 'offline');
  if (!remote) {
    throw new Error('PROFANUS_ENGINE_REMOTE em falta (sem default offline com NODE_ENV=production)');
  }
  if (!['offline', 'fixtures', 'tisme'].includes(remote)) {
    throw new Error(`PROFANUS_ENGINE_REMOTE inválido: ${remote}`);
  }
  const allowFixtureRuns = process.env.PROFANUS_ALLOW_FIXTURE_RUNS === '1';
  if (remote !== 'tisme' && production && !allowFixtureRuns) {
    throw new Error(`PROFANUS_ENGINE_REMOTE=${remote} exige PROFANUS_ALLOW_FIXTURE_RUNS=1 em produção`);
  }

  if (!fileExists(path.join(appDir, 'package.json'))) {
    throw new Error(`app dir inválido (sem package.json): ${appDir}`);
  }
  if (!fs.existsSync(path.join(engineDir, 'profanus', '__main__.py'))) {
    throw new Error(`engine dir inválido (sem profanus/__main__.py): ${engineDir}`);
  }

  return {
    once,
    appDir,
    engineDir,
    evidenceDir,
    databaseUrl,
    hmacSecret,
    callbackUrl,
    concurrency,
    pollMs,
    callbackTimeoutMs,
    shutdownGraceMs,
    staleSec,
    timeoutMs,
    onceMax,
    rps,
    stages,
    remote,
    allowFixtureRuns,
    python: strEnv('PROFANUS_PYTHON', 'python3'),
  };
}

/* ------------------------------------------------------------------- base */

function loadPg(appDir) {
  const requireFromApp = createRequire(path.join(appDir, 'package.json'));
  try {
    return requireFromApp('pg');
  } catch (err) {
    throw new Error(`pg não encontrado em ${appDir}/node_modules: ${err.message}`);
  }
}

function makeOrgCache(pool) {
  let ids = [];
  let at = 0;
  return async function getOrgIds() {
    if (ids.length > 0 && Date.now() - at < 15000) return ids;
    const res = await pool.query('SELECT id::text AS id FROM orgs ORDER BY id');
    ids = res.rows.map((row) => row.id);
    at = Date.now();
    return ids;
  };
}

/**
 * Um role com BYPASSRLS (ou superuser) vê a fila inteira numa query. Sem isso,
 * a fila é percorrida org a org com app.org_id posto — mais lento, mas suficiente
 * para um role de worker sujeito a RLS. A escolha é detetada, nunca assumida.
 */
async function detectBypassRls(pool) {
  try {
    const res = await pool.query(
      'SELECT COALESCE(rolsuper OR rolbypassrls, false) AS bypass FROM pg_roles WHERE rolname = current_user',
    );
    return res.rows[0]?.bypass === true;
  } catch {
    return false;
  }
}

const CLAIM_COLUMNS = `r.id::text AS id,
             r.org_id::text AS org_id,
             r.asset_id::text AS asset_id,
             r.profile,
             r.mode,
             r.scope_canonical,
             r.scope_sha256,
             a.kind,
             a.value`;

/**
 * Reivindica um run pending dentro da transação já aberta (e com app.org_id posto
 * no ramo RLS). Devolve { row } (agora running), { gateFailed } (portão != 'ok': o
 * run foi fechado em error + reembolso e o chamador tenta o seguinte) ou null (fila vazia).
 * Um só running por org: lock consultivo por org serializa o NOT EXISTS entre workers.
 */
async function claimInTx(client, orgId) {
  const res = await client.query(
    `
    SELECT ${CLAIM_COLUMNS}
      FROM runs r
      JOIN assets a ON a.id = r.asset_id AND a.org_id = r.org_id
     WHERE r.state = 'pending'
       AND ($1::uuid IS NULL OR r.org_id = $1::uuid)
       AND NOT EXISTS (
             SELECT 1 FROM runs x WHERE x.org_id = r.org_id AND x.state = 'running'
       )
     ORDER BY r.started_at ASC
       FOR UPDATE OF r SKIP LOCKED
     LIMIT 1
    `,
    [orgId],
  );
  if (res.rowCount === 0) return null;
  const row = res.rows[0];

  await client.query("SELECT pg_advisory_xact_lock(hashtext('profanus:run-claim:' || $1::text))", [
    row.org_id,
  ]);
  const busy = await client.query(
    "SELECT 1 FROM runs WHERE org_id = $1::uuid AND state = 'running' LIMIT 1",
    [row.org_id],
  );
  if ((busy.rowCount ?? 0) > 0) return null;

  const gate = await client.query('SELECT run_gate_check($1::uuid) AS code', [row.id]);
  const code = String(gate.rows[0]?.code ?? 'scope_mismatch');
  if (code !== 'ok') {
    await client.query(
      `
      UPDATE runs
         SET state = 'error',
             finished_at = now(),
             counters = counters || jsonb_build_object($2::text, 1)
       WHERE id = $1::uuid
      `,
      [row.id, `gate_${code}`],
    );
    // Run fixture não reservou crédito: nada a devolver.
    if (row.mode !== 'fixture') {
      await client.query("SELECT credit_close_run($1::uuid, 'error', $2::uuid)", [
        row.id,
        row.org_id,
      ]);
    }
    return { gateFailed: { id: row.id, orgId: row.org_id, code } };
  }

  await client.query(
    "UPDATE runs SET state = 'running', started_at = now() WHERE id = $1::uuid",
    [row.id],
  );
  return { row };
}

/** Uma transação de claim; repete enquanto o portão fechar runs (cada um commitado). */
async function claimLoop(pool, orgId) {
  for (;;) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (orgId) await client.query("SELECT set_config('app.org_id', $1, true)", [orgId]);
      const claimed = await claimInTx(client, orgId);
      await client.query('COMMIT');
      if (!claimed) return null;
      if (claimed.gateFailed) {
        log('warn', 'run.gate_failed', claimed.gateFailed);
        continue;
      }
      return claimed.row;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

async function claimGlobal(pool) {
  return claimLoop(pool, null);
}

async function claimOne(pool, getOrgIds, bypassRls) {
  if (bypassRls) return claimGlobal(pool);

  const orgIds = await getOrgIds();
  if (orgIds.length === 0) return null;

  for (const orgId of shuffle(orgIds)) {
    const row = await claimLoop(pool, orgId);
    if (row) return row;
  }
  return null;
}

/** Re-checagem do portão numa transação nova, imediatamente antes do spawn. */
async function gateCheck(pool, orgId, runId) {
  return withOrg(pool, orgId, async (client) => {
    const res = await client.query('SELECT run_gate_check($1::uuid) AS code', [runId]);
    return String(res.rows[0]?.code ?? 'scope_mismatch');
  });
}

/** Último recurso quando o callback não aceita o estado final: run nunca fica running. */
async function updateRunDirect(pool, orgId, runId, state, counters) {
  return withOrg(pool, orgId, async (client) => {
    // Guarda: só transita de pending/running — um run que o callback já fechou
    // 'done' não pode ser reescrito para 'error' (nem re-refundado).
    const res = await client.query(
      `
      UPDATE runs
         SET state = $3,
             finished_at = COALESCE(finished_at, now()),
             counters = counters || $4::jsonb
       WHERE id = $1::uuid
         AND org_id = $2::uuid
         AND state IN ('pending', 'running')
      RETURNING id::text AS id
      `,
      [runId, orgId, state, JSON.stringify(counters ?? {})],
    );
    // Run terminou em error fora da rota do callback: devolve os créditos (apenas live),
    // na mesma transação (credit_close_run é idempotente; 'done' não re-refunda).
    if (state === 'error' && (res.rowCount ?? 0) > 0) {
      const modeRes = await client.query('SELECT mode FROM runs WHERE id = $1::uuid AND org_id = $2::uuid', [runId, orgId]);
      if (modeRes.rows[0]?.mode !== 'fixture') {
        const closed = await client.query(
          "SELECT credit_close_run($1::uuid, 'error', $2::uuid) AS amount",
          [runId, orgId],
        );
        const amount = Number(closed.rows[0]?.amount ?? 0);
        if (amount > 0) {
          log('info', 'credit.refunded', { runId, orgId, amount });
        }
      }
    }
    return res.rowCount;
  });
}

/** Converte um caminho absoluto dentro do run em caminho relativo seguro; null se escapar. */
function relativeEvidencePath(runDir, targetPath) {
  const rel = path.relative(path.resolve(runDir), path.resolve(targetPath));
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) {
    return null;
  }
  return rel.replace(/\\/g, '/');
}

/** Regista o manifesto de evidência na tabela evidence (idempotente por run+path). */
async function persistEvidence(pool, orgId, runId, runDir, files, rlog) {
  if (!Array.isArray(files) || files.length === 0) return 0;
  let inserted = 0;
  await withOrg(pool, orgId, async (client) => {
    for (const entry of files.slice(0, 2000)) {
      if (!entry || typeof entry !== 'object') continue;
      const rawPath = text(entry.path, 4096);
      const declaredPath = path.isAbsolute(rawPath)
        ? path.resolve(rawPath)
        : path.resolve(runDir, rawPath);
      if (!isInsideDir(runDir, declaredPath)) {
        rlog.write('warn', 'evidence.outside_run', { path: declaredPath });
        continue;
      }
      const safePath = realFileInside(runDir, declaredPath);
      if (!safePath) {
        rlog.write('warn', 'evidence.file_missing', { path: declaredPath });
        continue;
      }
      const fileInfo = sha256AndSizeNoFollow(safePath);
      if (!fileInfo) {
        rlog.write('warn', 'evidence.not_regular_file', { path: declaredPath });
        continue;
      }
      const { digest, bytes } = fileInfo;
      const declaredDigest = text(entry.sha256, 128).toLowerCase();
      if (declaredDigest && declaredDigest !== digest) {
        rlog.write('error', 'evidence.sha256_mismatch', {
          path: declaredPath,
          manifest: declaredDigest,
          computed: digest,
        });
        throw new Error(`evidence sha256 mismatch: ${relativeEvidencePath(runDir, safePath) ?? 'file'}`);
      }
      const storedPath = relativeEvidencePath(runDir, safePath);
      if (!storedPath) {
        rlog.write('warn', 'evidence.outside_run', { path: safePath });
        continue;
      }
      const mime = mimeFor(safePath);
      const res = await client.query(
        `
        INSERT INTO evidence (org_id, run_id, path, sha256, mime, bytes)
        SELECT $1::uuid, $2::uuid, $3, $4, $5, $6
         WHERE NOT EXISTS (
               SELECT 1 FROM evidence WHERE run_id = $2::uuid AND path = $3
         )
        `,
        [orgId, runId, storedPath, digest, mime, bytes],
      );
      inserted += res.rowCount ?? 0;
    }
  });
  return inserted;
}

async function countEvidence(pool, orgId, runId) {
  return withOrg(pool, orgId, async (client) => {
    const res = await client.query(
      'SELECT count(*)::int AS n FROM evidence WHERE run_id = $1::uuid',
      [runId],
    );
    return Number(res.rows[0]?.n ?? 0);
  });
}

/** Status da etapa segundo o motor (ok|degraded|failed); sem status, `errors` => failed. */
function stageStatus(result) {
  const status = result?.status;
  if (status === 'ok' || status === 'degraded' || status === 'failed') return status;
  return Array.isArray(result?.errors) && result.errors.length > 0 ? 'failed' : 'ok';
}

/** Liga cada evidência ao achado que a referencia (evidence.path = findings.evidence_path). */
async function linkEvidenceToFindings(pool, orgId, runId, rlog) {
  try {
    return await withOrg(pool, orgId, async (client) => {
      const res = await client.query(
        `
        UPDATE evidence e
           SET finding_id = f.id
          FROM findings f
         WHERE f.run_id = $1::uuid
           AND e.run_id = $1::uuid
           AND e.finding_id IS NULL
           AND f.evidence_path = e.path
        `,
        [runId],
      );
      return res.rowCount ?? 0;
    });
  } catch (err) {
    rlog.write('warn', 'evidence.link_failed', { error: err.message });
    return 0;
  }
}

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.jsonl') return 'application/x-ndjson';
  if (ext === '.json') return 'application/json';
  if (ext === '.md') return 'text/markdown';
  if (ext === '.txt') return 'text/plain';
  if (ext === '.sarif') return 'application/sarif+json';
  return 'application/octet-stream';
}

/* ----------------------------------------------------------------- motor */

function killGroup(child, signal) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // já terminou
    }
  }
}

function pipeLines(stream, onLine) {
  let buffer = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, index).replace(/\r$/, '');
      buffer = buffer.slice(index + 1);
      if (line !== '') onLine(line);
    }
    // Uma linha sem \n não pode crescer sem limite na memória.
    if (buffer.length > 32768) {
      onLine(buffer);
      buffer = '';
    }
  });
  stream.on('end', () => {
    if (buffer !== '') onLine(buffer.replace(/\r$/, ''));
  });
}

/**
 * Corre o motor. Devolve uma promessa que nunca rejeita: erros de spawn/exit/timeout
 * vêm no resultado para o chamador decidir o estado do run.
 */
function startEngine({ config, args, rlog }) {
  const started = Date.now();
  // O motor não precisa dos segredos do worker (DATABASE_URL/HMAC): passa só o
  // ambiente mínimo. SSH_AUTH_SOCK/HOME ficam para o modo --remote tisme.
  const childEnv = {
    PATH: process.env.PATH ?? '/usr/local/bin:/usr/bin:/bin',
    HOME: process.env.HOME ?? '/tmp',
    LANG: process.env.LANG ?? 'C.UTF-8',
    TMPDIR: process.env.TMPDIR ?? '/tmp',
    PYTHONUNBUFFERED: '1',
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONPATH: process.env.PYTHONPATH ?? '',
    SSH_AUTH_SOCK: process.env.SSH_AUTH_SOCK ?? '',
  };
  if (process.env.LC_ALL) childEnv.LC_ALL = process.env.LC_ALL;
  // Grafo de segurança (profanus-kb): sem repassar na whitelist, o motor degrada em silêncio.
  if (process.env.PROFANUS_KB) childEnv.PROFANUS_KB = process.env.PROFANUS_KB;
  // LLM opcional do motor (e3e_agent / OpenAIChat exige https://).
  for (const k of ['PROFANUS_LLM_URL', 'PROFANUS_LLM_KEY', 'PROFANUS_LLM_MODEL', 'PROFANUS_LLM_PROVIDER']) {
    if (process.env[k]) childEnv[k] = process.env[k];
  }
  // O motor recusa offline sem esta flag (cli.py); o worker já a exigiu para o run fixture.
  if (config.allowFixtureRuns) childEnv.PROFANUS_ALLOW_FIXTURE_RUNS = '1';

  let child;
  try {
    child = spawn(config.python, args, {
      cwd: config.engineDir,
      env: childEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
      // Grupo próprio: o timeout mata também subprocessos (ssh/ferramentas).
      detached: true,
    });
  } catch (err) {
    return {
      child: null,
      done: Promise.resolve({ spawnError: err, durationMs: 0, timedOut: false }),
    };
  }

  activeChildren.add(child);
  let timedOut = false;
  let settled = false;
  let timer = null;

  const done = new Promise((resolve) => {
    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      activeChildren.delete(child);
      resolve({ ...result, durationMs: Date.now() - started, timedOut });
    };

    timer = setTimeout(() => {
      timedOut = true;
      rlog.write('warn', 'engine.timeout', { afterMs: config.timeoutMs });
      killGroup(child, 'SIGKILL');
    }, config.timeoutMs);
    timer.unref?.();

    pipeLines(child.stdout, (line) => {
      rlog.write('info', 'engine.stdout', { line: line.slice(0, 4000) });
    });
    pipeLines(child.stderr, (line) => {
      rlog.write('info', 'engine.stderr', { line: line.slice(0, 4000) });
    });

    child.on('error', (err) => finish({ spawnError: err }));
    child.on('close', (code, signal) => finish({ code, signal }));
  });

  return { child, done };
}

/* --------------------------------------------------------------- callback */

/** A2: sig = hex HMAC-SHA256(secret, ts + "." + nonce + "." + body). */
function signBody(secret, ts, nonce, body) {
  return crypto
    .createHmac('sha256', secret)
    .update(String(ts), 'utf8')
    .update('.', 'utf8')
    .update(nonce, 'utf8')
    .update('.', 'utf8')
    .update(body, 'utf8')
    .digest('hex');
}

function sha256Hex(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

/** A2: nonce = sha256(run_id|stage|seq|sha256hex(body)); estável entre tentativas. */
function callbackNonce(runId, stage, seq, body) {
  return sha256Hex(`${runId}|${stage}|${seq}|${sha256Hex(body)}`);
}

// Contador de callbacks por run (seq no corpo e no nonce).
const callbackSeq = new Map();
function nextSeq(runId) {
  const seq = callbackSeq.get(runId) ?? 0;
  callbackSeq.set(runId, seq + 1);
  return seq;
}

/**
 * Envia um callback assinado. Máx. 5 tentativas, backoff exponencial com jitter.
 * O nonce é fixo por callback (reenvio = idempotente no servidor); só o ts é
 * reassinado a cada tentativa. 409 evidence_incomplete reemite com seq novo.
 */
async function postCallback(config, rlog, payload) {
  const sign = () => {
    const seq = nextSeq(payload.runId);
    const body = JSON.stringify({ ...payload, seq });
    return { body, nonce: callbackNonce(payload.runId, payload.stage, seq, body) };
  };
  let { body, nonce } = sign();
  let lastError = 'sem tentativas';

  for (let attempt = 1; attempt <= CALLBACK_MAX_ATTEMPTS; attempt += 1) {
    const ts = Math.floor(Date.now() / 1000);
    const headers = {
      'content-type': 'application/json',
      'x-prof-ts': String(ts),
      'x-prof-nonce': nonce,
      'x-prof-sig': signBody(config.hmacSecret, ts, nonce, body),
    };

    let retryAfterMs = Math.min(
      CALLBACK_BACKOFF_BASE_MS * 2 ** (attempt - 1) + jitter(250),
      10000,
    );

    try {
      const res = await fetch(config.callbackUrl, {
        method: 'POST',
        headers,
        body,
        redirect: 'error',
        signal: AbortSignal.timeout(config.callbackTimeoutMs),
      });
      const responseText = await res.text();
      let responseJson = null;
      try {
        responseJson = JSON.parse(responseText);
      } catch {
        // resposta não-JSON (proxy): fica o status.
      }

      if (res.ok) {
        rlog.write('info', 'callback.ok', {
          stage: payload.stage,
          attempt,
          idempotent: responseJson?.idempotent === true,
        });
        return { ok: true, status: res.status, body: responseJson };
      }

      const reason = typeof responseJson?.reason === 'string' ? responseJson.reason : '';
      const evidenceIncomplete = res.status === 409 && reason === 'evidence_incomplete';
      const retryable =
        evidenceIncomplete ||
        res.status === 408 ||
        res.status === 425 ||
        res.status === 429 ||
        res.status >= 500;
      lastError = `HTTP ${res.status}${reason ? ` (${reason})` : ''}: ${responseText.slice(0, 300)}`;

      if (!retryable) {
        rlog.write('error', 'callback.rejected', {
          stage: payload.stage,
          attempt,
          status: res.status,
          reason,
          body: responseText.slice(0, 300),
        });
        return { ok: false, status: res.status, error: lastError, permanent: true };
      }
      if (evidenceIncomplete) {
        retryAfterMs = 1000 + jitter(400);
        ({ body, nonce } = sign());
      }
    } catch (err) {
      lastError = err.message;
    }

    rlog.write('warn', 'callback.retry', {
      stage: payload.stage,
      attempt,
      maxAttempts: CALLBACK_MAX_ATTEMPTS,
      error: lastError,
      waitMs: attempt < CALLBACK_MAX_ATTEMPTS ? retryAfterMs : 0,
    });
    if (attempt < CALLBACK_MAX_ATTEMPTS) await sleep(retryAfterMs);
  }

  rlog.write('error', 'callback.exhausted', {
    stage: payload.stage,
    attempts: CALLBACK_MAX_ATTEMPTS,
    error: lastError,
  });
  return { ok: false, error: lastError };
}

/* ----------------------------------------------------------- transformação */

function orderedStages(runJson) {
  const stages = runJson?.stages;
  if (!stages || typeof stages !== 'object') return [];
  const keys = Object.keys(stages);
  const ordered = [
    ...STAGE_ORDER.filter((name) => keys.includes(name)),
    ...keys.filter((name) => !STAGE_ORDER.includes(name)).sort(),
  ];
  return ordered.map((name) => {
    const value = stages[name];
    return { name, result: value && typeof value === 'object' ? value : {} };
  });
}

function aggregateCoverage(stageResult) {
  const entries = Array.isArray(stageResult?.coverage) ? stageResult.coverage : [];
  let tested = 0;
  let skipped = 0;
  const notes = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const t = Number(entry.tested);
    const s = Number(entry.skipped);
    if (Number.isInteger(t) && t > 0) tested += t;
    if (Number.isInteger(s) && s > 0) skipped += s;
    const note = text(entry.note, 300);
    if (note) notes.add(note);
  }
  const note = [...notes].join('; ');
  return {
    tested,
    skipped,
    note: note === '' ? null : note.slice(0, 1000),
  };
}

function stageCounters(name, result) {
  return {
    [`${name}.observations`]: countOf(result.observations),
    [`${name}.candidates`]: countOf(result.candidates),
    [`${name}.coverage`]: countOf(result.coverage),
    [`${name}.errors`]: countOf(result.errors),
    [`${name}.seconds`]: round2(result.seconds),
  };
}

function buildFindings(runJson, manifest, runDir, rlog) {
  const files = Array.isArray(manifest?.files) ? manifest.files : [];
  const byStage = new Map();
  for (const entry of files) {
    if (!entry || typeof entry !== 'object') continue;
    const stage = text(entry.stage, 32);
    if (!byStage.has(stage)) byStage.set(stage, []);
    byStage.get(stage).push(entry);
  }

  const hashCache = new Map();
  const manifestHash = new Map();
  for (const entry of files) {
    if (entry && typeof entry.path === 'string' && typeof entry.sha256 === 'string') {
      const resolved = path.isAbsolute(entry.path)
        ? path.resolve(entry.path)
        : path.resolve(runDir, entry.path);
      manifestHash.set(resolved, entry.sha256);
    }
  }

  const findings = [];
  const source = Array.isArray(runJson?.findings) ? runJson.findings.slice(0, MAX_FINDINGS) : [];

  for (const [index, item] of source.entries()) {
    if (!item || typeof item !== 'object') continue;

    const rawSeverity = String(item.severity ?? '').toLowerCase();
    const rawConfidence = String(item.confidence ?? '').toLowerCase();
    const severity = SEVERITIES.has(rawSeverity) ? rawSeverity : 'info';
    const confidence = CONFIDENCES.has(rawConfidence) ? rawConfidence : 'info';
    if (severity !== rawSeverity || confidence !== rawConfidence) {
      rlog.write('warn', 'finding.normalized', {
        index,
        rawSeverity,
        rawConfidence,
      });
    }

    const evidencePath = pickEvidencePath(item, byStage, runDir);
    let digest = hashCache.get(evidencePath);
    if (!digest) {
      try {
        digest = sha256File(evidencePath);
      } catch {
        digest = null;
      }
      hashCache.set(evidencePath, digest);
      const declared = manifestHash.get(path.resolve(evidencePath));
      if (declared && digest && declared.toLowerCase() !== digest) {
        rlog.write('warn', 'evidence.sha256_mismatch', {
          path: evidencePath,
          manifest: declared,
          computed: digest,
        });
      }
    }

    const relEvidencePath = relativeEvidencePath(runDir, evidencePath) ?? 'run.json';
    findings.push({
      severity,
      cwe: stringList(item.cwe),
      cve: stringList(item.cve),
      endpoint: text(item.endpoint, 2048),
      confidence,
      title: text(item.title, 500) || 'Achado sem título',
      evidencePath: relEvidencePath.slice(0, 1024),
      // Campos extra: o callback atual valida-os fora (zod strip) e a tabela findings
      // ainda não tem coluna para eles. Vão também para worker-summary.json.
      sha256: digest ?? '',
      stage: text(item.stage, 32),
    });
  }

  return findings;
}

function pickEvidencePath(item, byStage, runDir) {
  const candidates = [];
  const embedded = item?.evidence;
  if (embedded && typeof embedded === 'object' && typeof embedded.evidence_path === 'string') {
    candidates.push(embedded.evidence_path);
  }
  const stage = text(item?.stage, 32);
  for (const entry of byStage.get(stage) ?? []) {
    if (entry && typeof entry.path === 'string') candidates.push(entry.path);
  }
  candidates.push(path.join(runDir, 'evidence.json'), path.join(runDir, 'run.json'));

  for (const candidate of candidates) {
    if (typeof candidate !== 'string' || candidate === '' || candidate.length > 1024) continue;
    try {
      const absolute = path.isAbsolute(candidate)
        ? path.resolve(candidate)
        : path.resolve(runDir, candidate);
      if (!isInsideDir(runDir, absolute)) continue;
      const safePath = realFileInside(runDir, absolute);
      if (safePath) return safePath;
    } catch {
      // tenta o próximo
    }
  }
  return path.join(runDir, 'run.json');
}

function writeJson(file, value) {
  try {
    fs.writeFileSync(file, `${JSON.stringify(value, null, 1)}\n`, { mode: 0o600 });
  } catch (err) {
    log('error', 'file.write_failed', { file, error: err.message });
  }
}

/* ---------------------------------------------------------------- execução */

const HEX64 = /^[0-9a-f]{64}$/;

async function failRun({ config, pool, row, rlog, reason, details, counters, engineExitCode }) {
  const payload = {
    runId: row.id,
    orgId: row.org_id,
    stage: 'worker',
    state: 'error',
    final: true,
    evidenceCount: 0,
    ...(Number.isInteger(engineExitCode) ? { engineExitCode } : {}),
    ...(HEX64.test(String(row.scope_sha256 ?? '')) ? { scopeSha256: row.scope_sha256 } : {}),
    counters: {
      engine_failed: 1,
      errors: 1,
      ...(counters ?? {}),
    },
    findings: [],
    coverage: { tested: 0, skipped: 0, note: reason.slice(0, 1000) },
    // Extra: a rota atual não tem coluna/field errors; fica no log e no summary.
    errors: [reason, ...(details ?? [])].slice(0, 20).map((line) => String(line).slice(0, 300)),
  };

  const sent = await postCallback(config, rlog, payload);
  if (!sent.ok) {
    try {
      await updateRunDirect(pool, row.org_id, row.id, 'error', {
        ...payload.counters,
        callback_failed: 1,
      });
      rlog.write('warn', 'run.error_direct', { reason: 'callback indisponível' });
    } catch (err) {
      rlog.write('error', 'run.error_direct_failed', { error: err.message });
    }
  }
  writeJson(path.join(rlog.dir, 'worker-failure.json'), {
    runId: row.id,
    reason,
    details: details ?? [],
    at: isoNow(),
  });
  return { ok: false, reason };
}

async function processRun(config, pool, row) {
  const runDir = path.join(config.evidenceDir, row.id);
  ensureDir(runDir);
  const rlog = new RunLog(runDir, row.id);
  rlog.write('info', 'run.start', {
    orgId: row.org_id,
    assetId: row.asset_id,
    assetKind: row.kind,
    assetValue: row.value,
    profile: row.profile ?? 'standard',
    remote: config.remote,
    stages: config.stages,
    evidenceDir: runDir,
  });

  const kind = String(row.kind ?? '');
  const value = String(row.value ?? '');
  if (!ASSET_KINDS.has(kind) || value.trim() === '') {
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: `Asset inválido: kind=${JSON.stringify(kind)} value=${JSON.stringify(value)}`,
      counters: { invalid_asset: 1 },
    });
  }

  // D5: motor offline só para runs fixture e só com PROFANUS_ALLOW_FIXTURE_RUNS=1.
  const offlineRemote = config.remote !== 'tisme';
  if (offlineRemote && (row.mode !== 'fixture' || !config.allowFixtureRuns)) {
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: `remote=${config.remote} só serve runs fixture com PROFANUS_ALLOW_FIXTURE_RUNS=1 (mode=${row.mode ?? 'null'})`,
      counters: { offline_live_refused: 1 },
    });
  }

  const scopeText = typeof row.scope_canonical === 'string' ? row.scope_canonical : '';
  if (scopeText === '' || !HEX64.test(String(row.scope_sha256 ?? ''))) {
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: 'run sem scope_canonical/scope_sha256',
      counters: { scope_missing: 1 },
    });
  }
  const scopeFile = path.join(runDir, 'scope.json');
  try {
    fs.writeFileSync(scopeFile, scopeText, { mode: 0o600 });
  } catch (err) {
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: `scope.json não gravado: ${err.message}`,
      counters: { scope_write_failed: 1 },
    });
  }

  const args = [
    '-m',
    'profanus',
    'run',
    '--asset',
    `${kind}=${value}`,
    '--stages',
    config.stages,
    '--out',
    runDir,
    '--remote',
    config.remote,
    '--rps',
    String(config.rps),
    '--scope',
    scopeFile,
    '--run-id',
    row.id,
    '--scope-sha256',
    row.scope_sha256,
  ];
  // O perfil define o orçamento de unidades do motor — e foi o que o cliente pagou.
  if (typeof row.profile === 'string' && row.profile !== '') {
    args.push('--profile', row.profile);
  }

  rlog.write('info', 'engine.spawn', {
    python: config.python,
    args: [...args],
  });

  // Re-checagem do portão numa tx nova: revogação entre claim e spawn não corre.
  let gateCode;
  try {
    gateCode = await gateCheck(pool, row.org_id, row.id);
  } catch (err) {
    gateCode = `gate_check_failed`;
    rlog.write('error', 'gate.check_failed', { error: err.message });
  }
  if (gateCode !== 'ok') {
    rlog.write('error', 'gate.blocked_before_spawn', { code: gateCode });
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: `portão fechado antes do spawn: ${gateCode}`,
      counters: { [`gate_${gateCode}`]: 1 },
    });
  }

  const engine = startEngine({ config, args, rlog });
  const outcome = await engine.done;
  rlog.write(outcome.spawnError || outcome.code !== 0 || outcome.timedOut ? 'error' : 'info', 'engine.exit', {
    code: outcome.code ?? null,
    signal: outcome.signal ?? null,
    timedOut: outcome.timedOut === true,
    durationMs: outcome.durationMs,
    spawnError: outcome.spawnError ? outcome.spawnError.message : null,
  });

  // Exit 6 = alguma etapa falhou mas há run.json: segue o caminho normal (fases
  // reportadas) e o run fecha em error. 3/4/5 e o resto: sem resultado utilizável.
  const stageFailedExit = !outcome.spawnError && !outcome.timedOut && outcome.code === 6;
  if (!stageFailedExit && (outcome.spawnError || outcome.timedOut || outcome.code !== 0)) {
    const reason = outcome.spawnError
      ? `Falha ao arrancar o motor: ${outcome.spawnError.message}`
      : outcome.timedOut
        ? `Motor excedeu o timeout de ${config.timeoutMs} ms`
        : `Motor terminou com código ${outcome.code}${outcome.signal ? ` (${outcome.signal})` : ''}`;
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason,
      details: [`exit=${outcome.code ?? 'null'}`, `signal=${outcome.signal ?? 'null'}`],
      counters: {
        engine_exit_code: Number.isInteger(outcome.code) ? outcome.code : -1,
        ...(Number.isInteger(outcome.code) ? { [`engine_exit_${outcome.code}`]: 1 } : {}),
        timeout: outcome.timedOut ? 1 : 0,
      },
      engineExitCode: Number.isInteger(outcome.code) ? outcome.code : undefined,
    });
  }

  let runJson;
  try {
    runJson = readJsonFile(path.join(runDir, 'run.json'));
  } catch (err) {
    return failRun({
      config,
      pool,
      row,
      rlog,
      reason: `run.json ausente ou inválido: ${err.message}`,
      counters: { engine_no_output: 1 },
    });
  }

  let manifest = null;
  try {
    manifest = readJsonFile(path.join(runDir, 'evidence.json'));
  } catch (err) {
    rlog.write('warn', 'evidence.missing', { error: err.message });
  }

  const stages = orderedStages(runJson);
  const findings = buildFindings(runJson, manifest, runDir, rlog);
  const totals = {
    observations_total: 0,
    candidates_total: 0,
    errors_total: 0,
    seconds_total: 0,
    coverage_tested_total: 0,
    coverage_skipped_total: 0,
  };
  for (const { result } of stages) {
    totals.observations_total += countOf(result.observations);
    totals.candidates_total += countOf(result.candidates);
    totals.errors_total += countOf(result.errors);
    totals.seconds_total += Number.isFinite(Number(result.seconds)) ? Number(result.seconds) : 0;
    const coverage = aggregateCoverage(result);
    totals.coverage_tested_total += coverage.tested;
    totals.coverage_skipped_total += coverage.skipped;
  }
  totals.seconds_total = round2(totals.seconds_total);

  const callbackFailures = { count: 0 };
  const phases = stages.length > 0 ? stages : [{ name: 'worker', result: {} }];

  // A3: evidência gravada ANTES do callback final; falhar a gravar fecha o run em error.
  let evidenceInserted = 0;
  let evidencePersistFailed = false;
  const manifestFiles =
    manifest && Array.isArray(manifest.files) && manifest.files.length > 0 ? manifest.files : [];
  if (manifestFiles.length > 0) {
    try {
      evidenceInserted = await persistEvidence(
        pool,
        row.org_id,
        row.id,
        runDir,
        manifestFiles,
        rlog,
      );
      rlog.write('info', 'evidence.persisted', {
        manifestFiles: manifestFiles.length,
        inserted: evidenceInserted,
      });
    } catch (err) {
      evidencePersistFailed = true;
      rlog.write('error', 'evidence.persist_failed', { error: err.message });
    }
  }
  let evidenceCount = 0;
  try {
    evidenceCount = await countEvidence(pool, row.org_id, row.id);
  } catch (err) {
    evidencePersistFailed = true;
    rlog.write('error', 'evidence.count_failed', { error: err.message });
  }

  const phaseStatuses = phases.map((phase) => ({
    name: phase.name,
    status: stageStatus(phase.result),
  }));

  const reportedScopeSha =
    typeof runJson?.scope_sha256 === 'string' && HEX64.test(runJson.scope_sha256.toLowerCase())
      ? runJson.scope_sha256.toLowerCase()
      : null;
  const scopeShaMismatch = reportedScopeSha !== row.scope_sha256.toLowerCase();
  if (scopeShaMismatch) {
    rlog.write('error', 'scope.sha256_mismatch', {
      expected: row.scope_sha256,
      received: reportedScopeSha,
    });
  }

  let lastDelivered = false;
  for (const [index, phase] of phases.entries()) {
    const isLast = index === phases.length - 1;
    const status = phaseStatuses[index].status;
    const phaseState = status === 'failed' ? 'error' : 'done';
    const coverage = aggregateCoverage(phase.result);
    const finalState =
      phaseState === 'error' || evidencePersistFailed || stageFailedExit || scopeShaMismatch
        ? 'error'
        : phaseState;
    const payload = {
      runId: row.id,
      orgId: row.org_id,
      stage: phase.name,
      state: isLast ? finalState : phaseState,
      // O run fecha no último callback; os anteriores só fecham a fase.
      final: isLast,
      counters: {
        ...stageCounters(phase.name, phase.result),
        ...(status === 'degraded' ? { degraded: 1 } : {}),
        ...(isLast
          ? {
              ...totals,
              findings_total: findings.length,
              suppressed_total: countOf(runJson?.suppressed),
              callback_failed: callbackFailures.count,
              ...(phaseStatuses.some((p) => p.status === 'degraded') ? { degraded: 1 } : {}),
              ...(evidencePersistFailed ? { evidence_persist_failed: 1 } : {}),
              ...(scopeShaMismatch ? { scope_sha_mismatch: 1 } : {}),
              ...(stageFailedExit ? { engine_exit_6: 1 } : {}),
              ...(Number.isInteger(outcome.code) ? { engine_exit_code: outcome.code } : {}),
            }
          : {}),
      },
      findings: isLast ? findings.map(callbackFinding) : [],
      coverage,
      // Só o último callback leva os achados; os anteriores criam fase + cobertura.
      ...(isLast && Array.isArray(phase.result.errors) && phase.result.errors.length > 0
        ? { errors: phase.result.errors.slice(0, 20) }
        : {}),
      ...(isLast
        ? {
            engineExitCode: Number.isInteger(outcome.code) ? outcome.code : -1,
            scopeSha256: reportedScopeSha ?? '0'.repeat(64),
            evidenceCount,
            phases: phaseStatuses,
          }
        : {}),
    };

    const sent = await postCallback(config, rlog, payload);
    if (!sent.ok) {
      callbackFailures.count += 1;
      if (isLast) {
        try {
          await updateRunDirect(pool, row.org_id, row.id, 'error', {
            callback_failed: 1,
            findings_total: findings.length,
          });
          rlog.write('warn', 'run.error_direct', { reason: 'callback final recusado' });
        } catch (err) {
          rlog.write('error', 'run.error_direct_failed', { error: err.message });
        }
      }
    } else if (isLast) {
      lastDelivered = payload.state === 'done';
      if (manifestFiles.length > 0 && !evidencePersistFailed) {
        const linked = await linkEvidenceToFindings(pool, row.org_id, row.id, rlog);
        if (linked > 0) rlog.write('info', 'evidence.linked', { linked });
      }
    }
  }

  const summary = {
    runId: row.id,
    orgId: row.org_id,
    asset: `${kind}=${value}`,
    state: lastDelivered ? 'done' : 'error',
    engine: {
      code: outcome.code ?? null,
      signal: outcome.signal ?? null,
      durationMs: outcome.durationMs,
    },
    stages: phases.map((phase) => ({
      name: phase.name,
      state: stageStatus(phase.result) === 'failed' ? 'error' : 'done',
      status: stageStatus(phase.result),
      seconds: round2(phase.result.seconds),
      counters: stageCounters(phase.name, phase.result),
    })),
    findings,
    evidence: manifest?.files ?? [],
    evidenceInserted,
    callbackFailures: callbackFailures.count,
    finishedAt: isoNow(),
  };
  writeJson(path.join(runDir, 'worker-summary.json'), summary);
  rlog.write(lastDelivered ? 'info' : 'error', 'run.finish', {
    state: lastDelivered ? 'done' : 'error',
    findings: findings.length,
    evidenceInserted,
    callbackFailures: callbackFailures.count,
    durationMs: outcome.durationMs,
  });

  return { ok: lastDelivered, findings: findings.length };
}

/** O callback atual ignora `sha256` (zod strip) mas a rota pode evoluir para o aceitar. */
function callbackFinding(finding) {
  const { stage, evidence, gate_log, ...rest } = finding;
  const asText = (value, max) => {
    if (value === undefined || value === null) return '';
    const raw = typeof value === 'string' ? value : JSON.stringify(value);
    return raw.slice(0, max);
  };
  // O ecrã de detalhe mostra request/response; o schema do callback guarda em `detail`.
  const detail = {
    request: asText(evidence?.request, 4000),
    response: asText(evidence?.response, 4000),
    payload: asText(finding?.payload, 1000),
    cvss: Number.isFinite(Number(finding?.cvss)) ? Number(finding.cvss) : 0,
    reachability: asText(finding?.reachability, 40),
  };
  return { ...rest, detail };
}

/* ------------------------------------------------------------------ loop */

async function workerLoop(name, config, pool, getOrgIds, onceState, bypassRls) {
  while (!stopping) {
    let row = null;
    try {
      row = await claimOne(pool, getOrgIds, bypassRls);
    } catch (err) {
      log('error', 'queue.claim_failed', { worker: name, error: err.message });
      if (config.once) throw err;
      await sleep(config.pollMs);
      continue;
    }

    if (!row) {
      if (config.once) return;
      await sleep(config.pollMs + jitter(250));
      continue;
    }

    log('info', 'run.claimed', {
      worker: name,
      runId: row.id,
      orgId: row.org_id,
      asset: `${row.kind}=${row.value}`,
    });

    try {
      await processRun(config, pool, row);
    } catch (err) {
      log('error', 'run.crashed', { worker: name, runId: row.id, error: err.message, stack: err.stack?.slice(0, 2000) });
      try {
        await updateRunDirect(pool, row.org_id, row.id, 'error', { worker_crashed: 1 });
      } catch (inner) {
        log('error', 'run.crash_update_failed', { runId: row.id, error: inner.message });
      }
    } finally {
      callbackSeq.delete(row.id);
    }

    onceState.count += 1;
    if (config.once && onceState.count >= config.onceMax) {
      log('warn', 'worker.once_limit', { limit: config.onceMax });
      return;
    }
  }
}

async function main() {
  // .env de dev: não sobrepõe variáveis já exportadas (EnvironmentFile do systemd ganha).
  const envFile = strEnv('PROFANUS_WORKER_ENV_FILE', path.join(REPO_DIR, 'app', '.env'));
  const envLoaded = loadEnvFile(envFile);

  let config;
  try {
    config = readConfig(process.argv.slice(2));
  } catch (err) {
    log('error', 'config.invalid', { error: err.message, envFile });
    return 2;
  }

  ensureDir(config.evidenceDir);
  const { Pool } = loadPg(config.appDir);
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: Math.max(4, config.concurrency * 2 + 2),
    application_name: 'profanus-worker',
  });
  pool.on('error', (err) => log('error', 'db.pool_error', { error: err.message }));

  log('info', 'worker.start', {
    once: config.once,
    concurrency: config.concurrency,
    remote: config.remote,
    stages: config.stages,
    callbackUrl: config.callbackUrl,
    evidenceDir: config.evidenceDir,
    engineDir: config.engineDir,
    envFile: envLoaded ? envFile : null,
    node: process.version,
  });

  // SIGTERM/SIGINT registado antes do trabalho lento (stale check, fila): parar de
  // aceitar runs, dar tempo aos motores em curso, terminar o que sobrar, fechar pool.
  let jobs = [];
  let shuttingDown = false;
  let shutdownPromise = null;
  const beginShutdown = () => {
    if (shutdownPromise) return;
    shuttingDown = true;
    stopping = true;
    log('info', 'worker.shutdown', { jobs: jobs.length, graceMs: config.shutdownGraceMs });
    shutdownPromise = (async () => {
      const timer = setTimeout(() => {
        for (const child of activeChildren) killGroup(child, 'SIGTERM');
        const hard = setTimeout(() => {
          for (const child of activeChildren) killGroup(child, 'SIGKILL');
        }, 5000);
        hard.unref?.();
      }, config.shutdownGraceMs);
      timer.unref?.();

      await Promise.allSettled(jobs);
      clearTimeout(timer);
      await pool.end().catch(() => {});
      log('info', 'worker.stopped', {});
      process.exit(0);
    })().catch((err) => {
      log('error', 'worker.shutdown_failed', { error: err.message });
      process.exit(1);
    });
  };
  process.on('SIGTERM', beginShutdown);
  process.on('SIGINT', beginShutdown);

  const getOrgIds = makeOrgCache(pool);
  const bypassRls = await detectBypassRls(pool);
  log('info', 'worker.db_mode', {
    bypassRls,
    mode: bypassRls ? 'fila global' : 'fila por org (RLS)',
  });

  try {
    const recovered = await recoverStale(pool, getOrgIds, config.staleSec, bypassRls, log);
    log('info', 'worker.stale_check', { staleSec: config.staleSec, recovered });
  } catch (err) {
    log('error', 'worker.stale_check_failed', { error: err.message });
    if (config.once) {
      await pool.end().catch(() => {});
      return 1;
    }
  }

  try {
    const evidence = await recoverEvidence(pool, getOrgIds, config.evidenceDir, {
      persist: async (orgId, runId, runDir, files) => {
        const rlog = new RunLog(runDir, runId);
        return persistEvidence(pool, orgId, runId, runDir, files, rlog);
      },
      readManifest: (file) => readJsonFile(file),
      log,
    });
    log('info', 'worker.evidence_recover', evidence);
    const pruned = await pruneNonces(pool, log);
    log('info', 'worker.nonce_prune', { pruned });
  } catch (err) {
    log('error', 'worker.recover_extra_failed', { error: err.message });
  }

  const maintenanceTimer = config.once
    ? null
    : setInterval(async () => {
        try {
          await pruneNonces(pool, log);
          await recoverStale(pool, getOrgIds, config.staleSec, bypassRls, log);
        } catch (err) {
          log('warn', 'worker.maintenance_failed', { error: err.message });
        }
      }, 60 * 60 * 1000);
  maintenanceTimer?.unref?.();

  const onceState = { count: 0 };
  for (let i = 0; i < config.concurrency; i += 1) {
    jobs.push(workerLoop(`w${i + 1}`, config, pool, getOrgIds, onceState, bypassRls));
  }

  try {
    const results = await Promise.allSettled(jobs);
    if (shuttingDown) return 0; // o handler já fecha o pool e sai
    const failed = results.find((result) => result.status === 'rejected');
    if (failed) {
      log('error', 'worker.loop_failed', { error: String(failed.reason?.message ?? failed.reason) });
      await pool.end().catch(() => {});
      return 1;
    }
    await pool.end();
    log('info', 'worker.done', { processed: onceState.count });
    return 0;
  } catch (err) {
    log('error', 'worker.fatal', { error: err.message });
    await pool.end().catch(() => {});
    return 1;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    log('error', 'worker.fatal', { error: err.message, stack: err.stack?.slice(0, 2000) });
    process.exitCode = 1;
  });
