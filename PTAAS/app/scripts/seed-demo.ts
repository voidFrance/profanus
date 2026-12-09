/**
 * Seed de demonstração do console (idempotente).
 *
 * Cria 1 org, 2 utilizadores, 3 alvos, 4 runs, 6 fases por run, cobertura,
 * 8 achados com descrição/impacto/correção e evidência indexada.
 *
 * Uso (a partir de app/):
 *   node --env-file=.env scripts/seed-demo.ts
 *
 * Credenciais do conselho:
 *   conselho@profanus.test / Profanus-demo-2026
 *   analista@profanus.test / Profanus-demo-2026
 *
 * Pode voltar a correr: todos os ids são determinísticos (`stableUuid`) e as
 * escritas fazem upsert, sem duplicar linhas.
 */

import { createHash } from 'node:crypto';
import { hash as argon2Hash } from '@node-rs/argon2';
import pg from 'pg';

const { Pool } = pg;

if (process.env.NODE_ENV === 'production') {
  throw new Error(
    'seed-demo é só para desenvolvimento local; recusado com NODE_ENV=production.',
  );
}

const DEMO_PASSWORD = 'Profanus-demo-2026';
const ORG_SLUG = 'demo-conselho';

function stableUuid(key: string): string {
  const hex = createHash('sha256').update(`profanus-seed:${key}`).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

interface SeedAsset {
  key: string;
  kind: 'domain' | 'ip';
  value: string;
}

const assets: SeedAsset[] = [
  { key: 'loja', kind: 'domain', value: 'loja.exemplo.com.br' },
  { key: 'api', kind: 'domain', value: 'api.loja.exemplo.com.br' },
  { key: 'checkout', kind: 'domain', value: 'checkout.exemplo.com.br' },
];

interface SeedPhase {
  name: string;
  state: 'pending' | 'running' | 'done' | 'error';
  seconds: number;
  observations: number;
  coverage: number;
  candidates: number;
  errors: number;
}

interface SeedRun {
  key: string;
  assetKey: string;
  state: 'pending' | 'running' | 'done' | 'error';
  offsetHours: number;
  phases: SeedPhase[];
  findings: number;
}

const runA: SeedPhase[] = [
  { name: 'e0', state: 'done', seconds: 0.42, observations: 12, coverage: 8, candidates: 0, errors: 0 },
  { name: 'e1', state: 'done', seconds: 8.2, observations: 64, coverage: 32, candidates: 0, errors: 0 },
  { name: 'e2', state: 'done', seconds: 0.34, observations: 7, coverage: 6, candidates: 3, errors: 0 },
  { name: 'e3', state: 'done', seconds: 12.4, observations: 28, coverage: 14, candidates: 4, errors: 1 },
  { name: 'e4', state: 'done', seconds: 2.1, observations: 8, coverage: 4, candidates: 2, errors: 0 },
  { name: 'e5', state: 'done', seconds: 0.2, observations: 4, coverage: 4, candidates: 0, errors: 0 },
];

const runB: SeedPhase[] = [
  { name: 'e0', state: 'done', seconds: 0.31, observations: 9, coverage: 6, candidates: 0, errors: 0 },
  { name: 'e1', state: 'done', seconds: 5.7, observations: 41, coverage: 21, candidates: 0, errors: 0 },
  { name: 'e2', state: 'done', seconds: 0.28, observations: 5, coverage: 4, candidates: 2, errors: 0 },
  { name: 'e3', state: 'done', seconds: 7.9, observations: 18, coverage: 9, candidates: 3, errors: 0 },
  { name: 'e4', state: 'done', seconds: 1.3, observations: 6, coverage: 3, candidates: 1, errors: 0 },
  { name: 'e5', state: 'done', seconds: 0.18, observations: 3, coverage: 3, candidates: 0, errors: 0 },
];

const runC: SeedPhase[] = [
  { name: 'e0', state: 'done', seconds: 0.27, observations: 8, coverage: 5, candidates: 0, errors: 0 },
  { name: 'e1', state: 'done', seconds: 4.4, observations: 33, coverage: 17, candidates: 0, errors: 0 },
  { name: 'e2', state: 'done', seconds: 0.19, observations: 4, coverage: 3, candidates: 1, errors: 0 },
  { name: 'e3', state: 'done', seconds: 5.2, observations: 14, coverage: 7, candidates: 2, errors: 0 },
  { name: 'e4', state: 'done', seconds: 0.9, observations: 4, coverage: 2, candidates: 1, errors: 0 },
  { name: 'e5', state: 'done', seconds: 0.15, observations: 3, coverage: 3, candidates: 0, errors: 0 },
];

const runD: SeedPhase[] = [
  { name: 'e0', state: 'done', seconds: 0.35, observations: 11, coverage: 7, candidates: 0, errors: 0 },
  { name: 'e1', state: 'done', seconds: 6.1, observations: 48, coverage: 24, candidates: 0, errors: 0 },
  { name: 'e2', state: 'running', seconds: 0.4, observations: 3, coverage: 2, candidates: 1, errors: 0 },
  { name: 'e3', state: 'pending', seconds: 0, observations: 0, coverage: 0, candidates: 0, errors: 0 },
  { name: 'e4', state: 'pending', seconds: 0, observations: 0, coverage: 0, candidates: 0, errors: 0 },
  { name: 'e5', state: 'pending', seconds: 0, observations: 0, coverage: 0, candidates: 0, errors: 0 },
];

const runs: SeedRun[] = [
  { key: 'run-a', assetKey: 'api', state: 'done', offsetHours: 2, phases: runA, findings: 3 },
  { key: 'run-b', assetKey: 'loja', state: 'done', offsetHours: 26, phases: runB, findings: 2 },
  { key: 'run-c', assetKey: 'checkout', state: 'done', offsetHours: 74, phases: runC, findings: 3 },
  { key: 'run-d', assetKey: 'api', state: 'running', offsetHours: 0.15, phases: runD, findings: 0 },
];

interface SeedFinding {
  key: string;
  runKey: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  cwe: string[];
  cve: string[];
  endpoint: string;
  confidence: 'proved' | 'version' | 'info';
  description: string;
  impact: string;
  remediation: string;
  request: string;
  response: string;
}

const findings: SeedFinding[] = [
  {
    key: 'bola-ledger',
    runKey: 'run-a',
    severity: 'critical',
    title: 'BOLA / IDOR em leitura de extrato multi-tenant',
    cwe: ['CWE-639', 'CWE-284'],
    cve: [],
    endpoint: 'GET /v1/tenants/{tenant_id}/ledger',
    confidence: 'proved',
    description:
      'A rota de extrato aceita o tenant_id do caminho sem cruzar com a organização da sessão. Um utilizador autenticado no tenant ten_0011b recebe HTTP 200 e o extrato completo de ten_99281a.',
    impact:
      'Qualquer conta autenticada consegue enumerar saldos, movimentos e chaves Pix E2E de outros tenants mudando um parâmetro na URL.',
    remediation:
      'Derivar a organização exclusivamente da sessão no servidor e aplicar org_id = $session_org_id em todas as consultas ao ledger, com policy RLS no Postgres como segunda barreira.',
    request: [
      'GET /v1/tenants/ten_99281a/ledger?limit=2 HTTP/1.1',
      'Host: api.loja.exemplo.com.br',
      'Authorization: Bearer <token do tenant ten_0011b>',
      'X-Request-Id: prf-e2-9811a',
      'Accept: application/json',
    ].join('\n'),
    response: [
      'HTTP/1.1 200 OK',
      'Content-Type: application/json; charset=utf-8',
      'Cache-Control: no-store',
      '',
      '{',
      '  "tenant_id": "ten_99281a",',
      '  "balance_brl": "48210.50",',
      '  "entries": [',
      '    { "id": "tx_774", "amount_brl": "-1250.00", "pix_e2e": "E00416968202611281158aB9" }',
      '  ]',
      '}',
    ].join('\n'),
  },
  {
    key: 'pix-race',
    runKey: 'run-a',
    severity: 'critical',
    title: 'Débito PIX duplicado por condição de corrida',
    cwe: ['CWE-362'],
    cve: [],
    endpoint: 'POST /v1/pix/debit',
    confidence: 'proved',
    description:
      'Dois pedidos concorrentes com a mesma Idempotency-Key mas corpos diferentes passam ambos pela verificação de saldo antes de qualquer lock, produzindo dois débitos.',
    impact:
      'O titular pode debitar duas vezes o mesmo saldo ou gerar saldo negativo; a conciliação posterior fica inconsistente.',
    remediation:
      'Adquirir um lock por conta (SELECT ... FOR UPDATE ou advisory lock) antes de ler o saldo e gravar o movimento, e tornar a Idempotency-Key única por operação.',
    request: [
      'POST /v1/pix/debit HTTP/1.1',
      'Host: api.loja.exemplo.com.br',
      'Content-Type: application/json',
      'Idempotency-Key: prf-race-77',
      '',
      '{"account_id":"acc_441","amount_brl":"250.00","pix_key":"+5511999990000"}',
    ].join('\n'),
    response: [
      'HTTP/1.1 201 Created',
      'Content-Type: application/json',
      '',
      '{"debit_id":"deb_991","status":"settled","balance_brl":"-250.00"}',
    ].join('\n'),
  },
  {
    key: 'otp-rate',
    runKey: 'run-a',
    severity: 'high',
    title: 'Ausência de rate limit em verificação de código OTP',
    cwe: ['CWE-307'],
    cve: [],
    endpoint: 'POST /v1/auth/otp/verify',
    confidence: 'proved',
    description:
      'Sessenta tentativas de código em menos de um minuto devolvem sempre 401, sem 429, sem atraso e sem invalidar o challenge_id.',
    impact:
      'Um atacante pode testar códigos de seis dígitos em rajada até acertar, tomando conta de sessões de terceiros.',
    remediation:
      'Aplicar janela deslizante por challenge_id (máximo 5 falhas) e por IP (10/min), devolver 429 com Retry-After e revogar o challenge à quinta falha.',
    request: [
      'POST /v1/auth/otp/verify HTTP/1.1',
      'Host: api.loja.exemplo.com.br',
      'Content-Type: application/json',
      '',
      '{"challenge_id":"chg_4190","code":"000059"}',
    ].join('\n'),
    response: [
      'HTTP/1.1 401 Unauthorized',
      'Content-Type: application/json',
      'X-Attempts-Count: 60',
      '',
      '{"error":"invalid_code"}',
    ].join('\n'),
  },
  {
    key: 'webhook-ssrf',
    runKey: 'run-b',
    severity: 'high',
    title: 'SSRF em pré-visualização de webhook sem bloqueio de rede privada',
    cwe: ['CWE-918'],
    cve: [],
    endpoint: 'POST /api/webhooks/preview',
    confidence: 'proved',
    description:
      'O servidor resolve e abre TCP para 169.254.169.254 a partir do campo url, sem validar o destino depois do DNS.',
    impact:
      'Permite mapear portas internas e tentar ler metadados de instância a partir da rede da aplicação.',
    remediation:
      'Resolver DNS antes da ligação, rejeitar loopback, link-local, RFC1918 e ULA, e ligar ao IP já validado desativando redirects.',
    request: [
      'POST /api/webhooks/preview HTTP/1.1',
      'Host: loja.exemplo.com.br',
      'Content-Type: application/json',
      '',
      '{"url":"http://169.254.169.254/latest/meta-data/"}',
    ].join('\n'),
    response: [
      'HTTP/1.1 502 Bad Gateway',
      'Content-Type: application/json',
      '',
      '{"error":"upstream_timeout","resolved_ip":"169.254.169.254"}',
    ].join('\n'),
  },
  {
    key: 'jwt-none',
    runKey: 'run-b',
    severity: 'high',
    title: 'Token JWT com alg=none aceite na troca de sessão',
    cwe: ['CWE-347'],
    cve: [],
    endpoint: 'POST /api/session/exchange',
    confidence: 'proved',
    description:
      'A biblioteca de verificação aceita o cabeçalho alg=none e devolve sessão para o sub indicado, sem validar assinatura.',
    impact:
      'Qualquer pessoa pode forjar um token com o sub de outro utilizador e obter uma sessão válida.',
    remediation:
      'Fixar os algoritmos aceites (RS256/ES256), rejeitar none e validar issuer, audience e expiração antes de emitir sessão.',
    request: [
      'POST /api/session/exchange HTTP/1.1',
      'Host: loja.exemplo.com.br',
      'Content-Type: application/json',
      '',
      '{"jwt":"eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1c3JfMDEifQ."}',
    ].join('\n'),
    response: [
      'HTTP/1.1 200 OK',
      'Set-Cookie: __Host-sess=<sessão emitida>; HttpOnly; Secure; SameSite=Lax',
      '',
      '{"authenticated":true,"sub":"usr_01"}',
    ].join('\n'),
  },
  {
    key: 'search-xss',
    runKey: 'run-c',
    severity: 'medium',
    title: 'XSS refletido no parâmetro q da pesquisa',
    cwe: ['CWE-79'],
    cve: [],
    endpoint: 'GET /busca?q=',
    confidence: 'proved',
    description:
      'O parâmetro q é interpolado no HTML de resposta sem escape; payload com evento onerror executa no contexto da loja.',
    impact:
      'Execução de script no navegador da vítima, com acesso a cookies não HttpOnly e a ações em nome da sessão.',
    remediation:
      'Escapar a saída por contexto (HTML, atributo, URL), aplicar Content-Security-Policy sem unsafe-inline e validar o parâmetro no servidor.',
    request: [
      'GET /busca?q=%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E HTTP/1.1',
      'Host: checkout.exemplo.com.br',
      '',
    ].join('\n'),
    response: [
      'HTTP/1.1 200 OK',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<p>Resultados para <img src=x onerror=alert(1)></p>',
    ].join('\n'),
  },
  {
    key: 'error-headers',
    runKey: 'run-c',
    severity: 'medium',
    title: 'Cabeçalhos de segurança ausentes nas páginas de erro',
    cwe: ['CWE-693'],
    cve: [],
    endpoint: 'GET /checkout/erro',
    confidence: 'proved',
    description:
      'As respostas 4xx/5xx perdem CSP, X-Content-Type-Options e Referrer-Policy que existem nas respostas 200.',
    impact:
      'Páginas de erro ficam mais expostas a injeção de conteúdo e a fuga de referrer para domínios externos.',
    remediation:
      'Aplicar os cabeçalhos no middleware/proxy para todas as respostas, incluindo erros, e cobrir os casos 4xx/5xx em teste de regressão.',
    request: [
      'GET /checkout/erro?pedido=inexistente HTTP/1.1',
      'Host: checkout.exemplo.com.br',
      '',
    ].join('\n'),
    response: [
      'HTTP/1.1 404 Not Found',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<h1>Pedido não encontrado</h1>',
    ].join('\n'),
  },
  {
    key: 'server-version',
    runKey: 'run-c',
    severity: 'low',
    title: 'Divulgação da versão do servidor no cabeçalho Server',
    cwe: ['CWE-200'],
    cve: [],
    endpoint: 'GET /',
    confidence: 'proved',
    description:
      'A resposta pública identifica a versão exata do servidor HTTP, facilitando a escolha de exploits conhecidos.',
    impact:
      'Reduz o esforço de reconhecimento de um atacante e permite dirigir ataques a versões com CVE pública.',
    remediation:
      'Remover a versão do cabeçalho Server ou configurar um valor genérico no proxy, e manter o servidor atualizado.',
    request: ['GET / HTTP/1.1', 'Host: checkout.exemplo.com.br', ''].join('\n'),
    response: [
      'HTTP/1.1 200 OK',
      'Server: Apache/2.4.49 (Unix)',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<!doctype html><title>Checkout</title>',
    ].join('\n'),
  },
];

const COVERAGE_NOTES: Record<string, string> = {
  e0: 'posse DNS validada; inventário passivo',
  e1: 'crawl de rotas e endpoints; estáticos filtrados',
  e2: 'CVE por versão e cabeçalhos de autenticação',
  e3: 'classes de injeção, XSS e SSRF',
  e4: 'gates de lógica de negócio e idempotência',
  e5: 'provas SHA-256 e pacote de relatório',
};

function aggregateCounters(phases: SeedPhase[], findingsCount: number): Record<string, number> {
  const counters: Record<string, number> = {};
  let seconds = 0;
  let observations = 0;
  let coverage = 0;
  let candidates = 0;
  let errors = 0;
  for (const phase of phases) {
    counters[`${phase.name}.seconds`] = phase.seconds;
    counters[`${phase.name}.observations`] = phase.observations;
    counters[`${phase.name}.coverage`] = phase.coverage;
    counters[`${phase.name}.candidates`] = phase.candidates;
    counters[`${phase.name}.errors`] = phase.errors;
    seconds += phase.seconds;
    observations += phase.observations;
    coverage += phase.coverage;
    candidates += phase.candidates;
    errors += phase.errors;
  }
  counters.seconds_total = Number(seconds.toFixed(2));
  counters.observations_total = observations;
  counters.coverage_tested_total = coverage;
  counters.coverage_skipped_total = 4;
  counters.candidates_total = candidates;
  counters.findings_total = findingsCount;
  counters.errors_total = errors;
  return counters;
}

function runTimes(run: SeedRun): { startedAt: Date; finishedAt: Date | null } {
  const startedAt = new Date(Date.now() - run.offsetHours * 3600 * 1000);
  if (run.state !== 'done') return { startedAt, finishedAt: null };
  const duration = run.phases.reduce((total, phase) => total + phase.seconds, 0);
  return { startedAt, finishedAt: new Date(startedAt.getTime() + duration * 1000) };
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('DATABASE_URL em falta. Exemplo: node --env-file=.env scripts/seed-demo.ts');
    process.exit(1);
  }

  const passwordHash = await argon2Hash(DEMO_PASSWORD, {
    algorithm: 2,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const orgId = stableUuid('org');
    const orgResult = await client.query<{ id: string }>(
      `INSERT INTO orgs (id, name, slug)
       VALUES ($1, $2, $3)
       ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [orgId, 'Conselho Demo', ORG_SLUG],
    );
    const tenantId = orgResult.rows[0]?.id;
    if (!tenantId) throw new Error('Falha ao criar a org de demonstração');

    await client.query(`SELECT set_config('app.org_id', $1, true)`, [tenantId]);

    // Carteira inicial da org (F1): 100 créditos na primeira semente. DO NOTHING
    // no re-run — a semente é idempotente e não pode reaver saldo gasto por
    // demos anteriores; top-up é ação de operador, não do seed.
    await client.query(
      `INSERT INTO credit_wallets (org_id, balance)
       VALUES ($1, 100)
       ON CONFLICT (org_id) DO NOTHING`,
      [tenantId],
    );

    const users: Array<{ id: string; email: string; role: string }> = [
      { id: stableUuid('user-conselho'), email: 'conselho@profanus.test', role: 'owner' },
      { id: stableUuid('user-analista'), email: 'analista@profanus.test', role: 'analyst' },
    ];
    for (const user of users) {
      await client.query(
        `INSERT INTO users (id, org_id, email, password_hash, role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (email) DO UPDATE
           SET org_id = EXCLUDED.org_id,
               password_hash = EXCLUDED.password_hash,
               role = EXCLUDED.role`,
        [user.id, tenantId, user.email, passwordHash, user.role],
      );
    }

    for (const asset of assets) {
      await client.query(
        `INSERT INTO assets (id, org_id, kind, value, verify_token, verified_at)
         VALUES ($1, $2, $3, $4, $5, now() - interval '2 days')
         ON CONFLICT (id) DO UPDATE
           SET kind = EXCLUDED.kind,
               value = EXCLUDED.value,
               verify_token = EXCLUDED.verify_token,
               verified_at = EXCLUDED.verified_at`,
        [
          stableUuid(`asset-${asset.key}`),
          tenantId,
          asset.kind,
          asset.value,
          `profanus-verify=${sha256(`asset:${asset.key}`).slice(0, 16)}`,
        ],
      );
    }

    for (const run of runs) {
      const runId = stableUuid(`run-${run.key}`);
      const assetId = stableUuid(`asset-${run.assetKey}`);
      const times = runTimes(run);
      const counters = aggregateCounters(run.phases, run.findings);

      await client.query(
        `INSERT INTO runs (id, org_id, asset_id, state, started_at, finished_at, counters)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (id) DO UPDATE
           SET asset_id = EXCLUDED.asset_id,
               state = EXCLUDED.state,
               started_at = EXCLUDED.started_at,
               finished_at = EXCLUDED.finished_at,
               counters = EXCLUDED.counters`,
        [
          runId,
          tenantId,
          assetId,
          run.state,
          times.startedAt,
          times.finishedAt,
          JSON.stringify(counters),
        ],
      );

      for (const [ordinal, phase] of run.phases.entries()) {
        const phaseCounters = {
          [`${phase.name}.seconds`]: phase.seconds,
          [`${phase.name}.observations`]: phase.observations,
          [`${phase.name}.coverage`]: phase.coverage,
          [`${phase.name}.candidates`]: phase.candidates,
          [`${phase.name}.errors`]: phase.errors,
        };
        const startedAt =
          phase.state === 'pending'
            ? null
            : new Date(times.startedAt.getTime() + ordinal * 1000);
        const finishedAt =
          phase.state === 'done' && startedAt
            ? new Date(startedAt.getTime() + phase.seconds * 1000)
            : null;
        await client.query(
          `INSERT INTO phases (id, org_id, run_id, name, ordinal, state, started_at, finished_at, counters)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
           ON CONFLICT (id) DO UPDATE
             SET name = EXCLUDED.name,
                 ordinal = EXCLUDED.ordinal,
                 state = EXCLUDED.state,
                 started_at = EXCLUDED.started_at,
                 finished_at = EXCLUDED.finished_at,
                 counters = EXCLUDED.counters`,
          [
            stableUuid(`phase-${run.key}-${phase.name}`),
            tenantId,
            runId,
            phase.name,
            ordinal,
            phase.state,
            startedAt,
            finishedAt,
            JSON.stringify(phaseCounters),
          ],
        );

        await client.query(
          `INSERT INTO coverage (id, run_id, stage, tested, skipped, note)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (id) DO UPDATE
             SET tested = EXCLUDED.tested,
                 skipped = EXCLUDED.skipped,
                 note = EXCLUDED.note`,
          [
            stableUuid(`coverage-${run.key}-${phase.name}`),
            runId,
            phase.name,
            phase.coverage,
            phase.state === 'pending' ? 0 : ordinal === 1 ? 4 : ordinal === 3 ? 2 : 0,
            COVERAGE_NOTES[phase.name] ?? null,
          ],
        );
      }
    }

    for (const finding of findings) {
      const findingId = stableUuid(`finding-${finding.key}`);
      const runId = stableUuid(`run-${finding.runKey}`);
      const detail = { request: finding.request, response: finding.response };
      const evidenceBody = JSON.stringify({
        title: finding.title,
        request: finding.request,
        response: finding.response,
      });
      const evidencePath = `evidence/seed/${runId}/${finding.key}.json`;

      await client.query(
        `INSERT INTO findings (
           id, run_id, org_id, severity, cwe, cve, endpoint, confidence, title,
           evidence_path, description, impact, remediation, detail
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::jsonb)
         ON CONFLICT (id) DO UPDATE
           SET run_id = EXCLUDED.run_id,
               severity = EXCLUDED.severity,
               cwe = EXCLUDED.cwe,
               cve = EXCLUDED.cve,
               endpoint = EXCLUDED.endpoint,
               confidence = EXCLUDED.confidence,
               title = EXCLUDED.title,
               evidence_path = EXCLUDED.evidence_path,
               description = EXCLUDED.description,
               impact = EXCLUDED.impact,
               remediation = EXCLUDED.remediation,
               detail = EXCLUDED.detail`,
        [
          findingId,
          runId,
          tenantId,
          finding.severity,
          finding.cwe,
          finding.cve,
          finding.endpoint,
          finding.confidence,
          finding.title,
          evidencePath,
          finding.description,
          finding.impact,
          finding.remediation,
          JSON.stringify(detail),
        ],
      );

      await client.query(
        `INSERT INTO evidence (id, org_id, run_id, finding_id, path, sha256, mime, bytes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE
           SET path = EXCLUDED.path,
               sha256 = EXCLUDED.sha256,
               mime = EXCLUDED.mime,
               bytes = EXCLUDED.bytes`,
        [
          stableUuid(`evidence-${finding.key}`),
          tenantId,
          runId,
          findingId,
          evidencePath,
          sha256(evidenceBody),
          'application/json',
          Buffer.byteLength(evidenceBody, 'utf8'),
        ],
      );
    }

    await client.query('COMMIT');

    console.log('Seed demo concluído.');
    console.log(`Org: Conselho Demo (${ORG_SLUG}) — ${tenantId}`);
    console.log('Login: conselho@profanus.test / Profanus-demo-2026');
    console.log('       analista@profanus.test / Profanus-demo-2026');
    console.log(`${assets.length} alvos, ${runs.length} runs, ${findings.length} achados.`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

await main();
