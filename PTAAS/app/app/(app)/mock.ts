import type { BadgeSeverity } from "@/components/ui/badge";

export type AssetType = "API" | "Web App" | "Auth" | "Infra";

export interface AssetItem {
  id: string;
  target: string;
  type: AssetType;
  verified: boolean;
  verifyToken: string;
  lastRunId: string | null;
  lastRunAt: string;
  maxSeverity: BadgeSeverity | "none";
}

export type PhaseStatus = "pending" | "running" | "done" | "error";

export interface RunPhase {
  id: "E0" | "E1" | "E2" | "E3" | "E4" | "E5";
  name: string;
  detail: string;
  status: PhaseStatus;
  requests: number;
  endpoints: number;
  findings: number;
}

export interface LogEntry {
  ts: string;
  phase: RunPhase["id"];
  level: "info" | "warn" | "crit";
  msg: string;
}

export interface RunItem {
  id: string;
  assetId: string;
  assetTarget: string;
  status: PhaseStatus;
  startedAt: string;
  duration: string;
  findingsCount: number;
  critCount: number;
  phases: RunPhase[];
  logs: LogEntry[];
  relatedFindingIds: string[];
}

export const RUN_STATUS_META: Record<
  PhaseStatus,
  { severity: BadgeSeverity; label: string }
> = {
  done: { severity: "ok", label: "CONCLUÍDO" },
  running: { severity: "warn", label: "EM CURSO" },
  pending: { severity: "low", label: "FILA" },
  error: { severity: "crit", label: "ERRO" },
};

export const SEVERITY_LABEL: Record<BadgeSeverity, string> = {
  crit: "CRÍTICA",
  high: "ALTA",
  med: "MÉDIA",
  low: "BAIXA",
  info: "INFO",
  ok: "LIMPO",
  warn: "ALERTA",
};

export interface FindingItem {
  id: string;
  runId: string;
  assetTarget: string;
  title: string;
  severity: BadgeSeverity;
  confidence: "alta" | "média";
  cwe: string[];
  cve: string[];
  endpoint: string;
  discoveredAt: string;
  request: string;
  response: string;
  impact: string;
  remediation: string;
}

export const ASSETS: AssetItem[] = [
  {
    id: "ast-01",
    target: "api.pagamentos.corp.br",
    type: "API",
    verified: true,
    verifyToken: "profanus-verify=9f3a8c12e4b170d2",
    lastRunId: "run-048",
    lastRunAt: "agora",
    maxSeverity: "crit",
  },
  {
    id: "ast-02",
    target: "app.cliente.io",
    type: "Web App",
    verified: true,
    verifyToken: "profanus-verify=4d12b0aa718c3e90",
    lastRunId: "run-047",
    lastRunAt: "há 3h",
    maxSeverity: "high",
  },
  {
    id: "ast-03",
    target: "auth.cliente.io",
    type: "Auth",
    verified: false,
    verifyToken: "profanus-verify=7c88e1f0392a55bc",
    lastRunId: null,
    lastRunAt: "nunca",
    maxSeverity: "none",
  },
  {
    id: "ast-04",
    target: "edge-gw.corp.br",
    type: "Infra",
    verified: true,
    verifyToken: "profanus-verify=1a05f9d88c4261ef",
    lastRunId: "run-046",
    lastRunAt: "há 2d",
    maxSeverity: "low",
  },
];

export const RUNS: RunItem[] = [
  {
    id: "run-048",
    assetId: "ast-01",
    assetTarget: "api.pagamentos.corp.br",
    status: "running",
    startedAt: "2026-11-28 11:58:12 UTC",
    duration: "02m 14s",
    findingsCount: 3,
    critCount: 1,
    relatedFindingIds: ["F-1042", "F-1041"],
    phases: [
      {
        id: "E0",
        name: "Preflight & Posse",
        detail: "TXT DNS validado, janela de taxa 20 req/s",
        status: "done",
        requests: 14,
        endpoints: 1,
        findings: 0,
      },
      {
        id: "E1",
        name: "Descoberta de Superfície",
        detail: "OpenAPI /v1, rotas REST e cabeçalhos CORS",
        status: "done",
        requests: 312,
        endpoints: 46,
        findings: 0,
      },
      {
        id: "E2",
        name: "Auth & Sessão",
        detail: "JWT alg=none, BOLA/IDOR e escopos de token",
        status: "running",
        requests: 648,
        endpoints: 29,
        findings: 2,
      },
      {
        id: "E3",
        name: "Injeção & Parsing",
        detail: "SQLi parametrizado, SSRF e desserialização",
        status: "pending",
        requests: 0,
        endpoints: 0,
        findings: 0,
      },
      {
        id: "E4",
        name: "Lógica de Negócio",
        detail: "Condições de corrida em débito e idempotência",
        status: "pending",
        requests: 0,
        endpoints: 0,
        findings: 0,
      },
      {
        id: "E5",
        name: "Prova & Relatório",
        detail: "Replay determinístico e pacote de evidência",
        status: "pending",
        requests: 0,
        endpoints: 0,
        findings: 0,
      },
    ],
    logs: [
      {
        ts: "11:58:12.104",
        phase: "E0",
        level: "info",
        msg: "DNS TXT profanus-verify=9f3a... verificado em 42ms",
      },
      {
        ts: "11:58:19.441",
        phase: "E1",
        level: "info",
        msg: "46 endpoints indexados via /v1/openapi.json",
      },
      {
        ts: "11:59:04.882",
        phase: "E2",
        level: "crit",
        msg: "BOLA confirmado em GET /v1/tenants/{id}/ledger (HTTP 200 cross-tenant)",
      },
      {
        ts: "11:59:48.210",
        phase: "E2",
        level: "warn",
        msg: "Rate limit ausente em POST /v1/auth/otp/verify após 60 tentativas",
      },
    ],
  },
  {
    id: "run-047",
    assetId: "ast-02",
    assetTarget: "app.cliente.io",
    status: "done",
    startedAt: "2026-11-28 08:40:00 UTC",
    duration: "06m 48s",
    findingsCount: 4,
    critCount: 0,
    relatedFindingIds: ["F-1039"],
    phases: [
      { id: "E0", name: "Preflight & Posse", detail: "TXT DNS validado", status: "done", requests: 12, endpoints: 1, findings: 0 },
      { id: "E1", name: "Descoberta de Superfície", detail: "Rotas Next.js e API routes", status: "done", requests: 420, endpoints: 38, findings: 0 },
      { id: "E2", name: "Auth & Sessão", detail: "Cookies __Host-sess e CSRF", status: "done", requests: 510, endpoints: 18, findings: 1 },
      { id: "E3", name: "Injeção & Parsing", detail: "XSS refletido e CSP", status: "done", requests: 780, endpoints: 24, findings: 2 },
      { id: "E4", name: "Lógica de Negócio", detail: "Fluxo de convite e papéis", status: "done", requests: 215, endpoints: 9, findings: 1 },
      { id: "E5", name: "Prova & Relatório", detail: "4 achados reproduzidos", status: "done", requests: 24, endpoints: 4, findings: 0 },
    ],
    logs: [
      { ts: "08:40:00.112", phase: "E0", level: "info", msg: "Posse confirmada para app.cliente.io" },
      { ts: "08:43:18.509", phase: "E3", level: "warn", msg: "SSRF parcial em POST /api/webhooks/preview" },
      { ts: "08:46:48.004", phase: "E5", level: "info", msg: "Run concluído — 4 achados com prova anexada" },
    ],
  },
  {
    id: "run-046",
    assetId: "ast-04",
    assetTarget: "edge-gw.corp.br",
    status: "done",
    startedAt: "2026-11-26 19:12:30 UTC",
    duration: "04m 05s",
    findingsCount: 1,
    critCount: 0,
    relatedFindingIds: ["F-1039"],
    phases: [
      { id: "E0", name: "Preflight & Posse", detail: "TXT DNS validado", status: "done", requests: 10, endpoints: 1, findings: 0 },
      { id: "E1", name: "Descoberta de Superfície", detail: "TLS, cabeçalhos e portas expostas", status: "done", requests: 180, endpoints: 12, findings: 0 },
      { id: "E2", name: "Auth & Sessão", detail: "mTLS e tokens de serviço", status: "done", requests: 140, endpoints: 6, findings: 0 },
      { id: "E3", name: "Injeção & Parsing", detail: "Smuggling HTTP/1.1 -> HTTP/2", status: "done", requests: 290, endpoints: 8, findings: 1 },
      { id: "E4", name: "Lógica de Negócio", detail: "N/A para edge proxy", status: "done", requests: 16, endpoints: 2, findings: 0 },
      { id: "E5", name: "Prova & Relatório", detail: "1 achado de severidade baixa", status: "done", requests: 8, endpoints: 1, findings: 0 },
    ],
    logs: [
      { ts: "19:12:30.088", phase: "E0", level: "info", msg: "Preflight limpo para edge-gw.corp.br" },
      { ts: "19:16:35.410", phase: "E5", level: "info", msg: "Run concluído — 1 achado low" },
    ],
  },
];

export const FINDINGS: FindingItem[] = [
  {
    id: "F-1042",
    runId: "run-048",
    assetTarget: "api.pagamentos.corp.br",
    title: "BOLA / IDOR em leitura de extrato multi-tenant",
    severity: "crit",
    confidence: "alta",
    cwe: ["CWE-639", "CWE-284"],
    cve: ["N/A"],
    endpoint: "GET /v1/tenants/{tenant_id}/ledger",
    discoveredAt: "2026-11-28 11:59:04 UTC",
    request: [
      "GET /v1/tenants/ten_99281a/ledger?limit=2 HTTP/1.1",
      "Host: api.pagamentos.corp.br",
      "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c3JfMDEiLCJvcmdfaWQiOiJ0ZW5fMDAxMWIifQ.sig",
      "X-Request-Id: prf-e2-9811a",
      "Accept: application/json",
    ].join("\n"),
    response: [
      "HTTP/1.1 200 OK",
      "Content-Type: application/json; charset=utf-8",
      "Cache-Control: no-store",
      "",
      "{",
      '  "tenant_id": "ten_99281a",',
      '  "balance_brl": "48210.50",',
      '  "entries": [',
      '    { "id": "tx_774", "amount_brl": "-1250.00", "pix_e2e": "E00416968202611281158aB9" }',
      "  ]",
      "}",
    ].join("\n"),
    impact:
      "Qualquer utilizador autenticado no tenant ten_0011b consegue enumerar e ler saldos e chaves Pix E2E de outros tenants apenas substituindo o parâmetro tenant_id na rota.",
    remediation:
      "Derivar org_id exclusivamente da sessão autenticada no servidor e aplicar predicado AND org_id = $session_org_id (em conjunto com policy RLS no Postgres) antes de consultar o ledger.",
  },
  {
    id: "F-1041",
    runId: "run-048",
    assetTarget: "api.pagamentos.corp.br",
    title: "Ausência de rate limit em verificação de código OTP",
    severity: "high",
    confidence: "alta",
    cwe: ["CWE-307"],
    cve: ["N/A"],
    endpoint: "POST /v1/auth/otp/verify",
    discoveredAt: "2026-11-28 11:59:48 UTC",
    request: [
      "POST /v1/auth/otp/verify HTTP/1.1",
      "Host: api.pagamentos.corp.br",
      "Content-Type: application/json",
      "",
      '{"challenge_id":"chg_4190","code":"000059"}',
    ].join("\n"),
    response: [
      "HTTP/1.1 401 Unauthorized",
      "Content-Type: application/json",
      "X-Attempts-Count: 60",
      "",
      '{"error":"invalid_code"}',
    ].join("\n"),
    impact:
      "Um atacante pode testar códigos de 6 dígitos em rajada sem bloqueio HTTP 429 nem invalidação do desafio após N falhas.",
    remediation:
      "Aplicar janela deslizante em Postgres (máximo 5 tentativas por challenge_id e 10 por IP/min) devolvendo HTTP 429 com Retry-After e revogando o challenge_id na 5ª falha.",
  },
  {
    id: "F-1039",
    runId: "run-047",
    assetTarget: "app.cliente.io",
    title: "SSRF via pré-visualização de webhook sem bloqueio de rede privada",
    severity: "med",
    confidence: "média",
    cwe: ["CWE-918"],
    cve: ["N/A"],
    endpoint: "POST /api/webhooks/preview",
    discoveredAt: "2026-11-28 08:43:18 UTC",
    request: [
      "POST /api/webhooks/preview HTTP/1.1",
      "Host: app.cliente.io",
      "Content-Type: application/json",
      "",
      '{"url":"http://169.254.169.254/latest/meta-data/"}',
    ].join("\n"),
    response: [
      "HTTP/1.1 502 Bad Gateway",
      "Content-Type: application/json",
      "",
      '{"error":"upstream_timeout","resolved_ip":"169.254.169.254"}',
    ].join("\n"),
    impact:
      "O servidor resolve e tenta abrir ligação TCP para endereços link-local/RFC1918, permitindo mapeamento de portas internas e acesso potencial a metadados.",
    remediation:
      "Resolver DNS antes da ligação, rejeitar intervalos loopback/link-local/RFC1918/ULA e conectar diretamente no IP validado desativando redirects.",
  },
];

export const DASHBOARD_METRICS = {
  assetsTotal: ASSETS.length,
  runsThisWeek: 12,
  openFindings: 7,
  criticalFindings: 1,
};

export function findingToMarkdown(f: FindingItem): string {
  return [
    `# [${f.severity.toUpperCase()}] ${f.id} — ${f.title}`,
    "",
    `- **Alvo:** \`${f.assetTarget}\``,
    `- **Run:** \`${f.runId}\``,
    `- **Endpoint:** \`${f.endpoint}\``,
    `- **CWE:** ${f.cwe.join(", ")}`,
    `- **CVE:** ${f.cve.join(", ")}`,
    `- **Confiança:** ${f.confidence}`,
    `- **Detetado em:** ${f.discoveredAt}`,
    "",
    "## Evidência — Request",
    "```http",
    f.request,
    "```",
    "",
    "## Evidência — Response",
    "```http",
    f.response,
    "```",
    "",
    "## Impacto",
    f.impact,
    "",
    "## Correção",
    f.remediation,
    "",
  ].join("\n");
}
