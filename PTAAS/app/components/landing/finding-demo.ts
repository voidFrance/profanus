export interface DemoFinding {
  readonly id: string;
  readonly target: string;
  readonly title: string;
  readonly severity: "crit";
  readonly endpoint: string;
  readonly discoveredAt: string;
  readonly request: string;
  readonly response: string;
  readonly impact: string;
  readonly remediation: string;
}

/**
 * Achado de demonstração da landing. Dados de cliente substituídos; o pedido
 * e a resposta são o que o `.md` entrega, sem códigos internos na interface.
 */
export const DEMO_FINDING: DemoFinding = {
  id: "F-1042",
  target: "api.pagamentos.corp.br",
  title: "Leitura de extrato de outra organização",
  severity: "crit",
  endpoint: "GET /v1/tenants/{tenant_id}/ledger",
  discoveredAt: "2026-11-28 11:59:04 UTC",
  request: [
    "GET /v1/tenants/ten_99281a/ledger?limit=2 HTTP/1.1",
    "Host: api.pagamentos.corp.br",
    "Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c3JfMDEifQ.sig",
    "X-Request-Id: prf-9811a",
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
    "Qualquer usuário autenticado no tenant ten_0011b consegue enumerar e ler saldos e chaves Pix E2E de outros tenants apenas trocando o parâmetro tenant_id na rota.",
  remediation:
    "Derivar org_id exclusivamente da sessão autenticada no servidor e aplicar o predicado AND org_id = $session_org_id (com RLS no Postgres) antes de consultar o ledger.",
};

/** Artefacto `.md` determinístico; o hash sela pedido + resposta. */
export function buildFindingMarkdown(finding: DemoFinding, hash: string): string {
  return [
    `# [CRÍTICA] ${finding.id} — ${finding.title}`,
    "",
    `- **Alvo:** \`${finding.target}\``,
    `- **Endpoint:** \`${finding.endpoint}\``,
    `- **Detectado em:** ${finding.discoveredAt}`,
    `- **Prova:** sha256:${hash}`,
    "",
    "## Pedido",
    "```http",
    finding.request,
    "```",
    "",
    "## Resposta",
    "```http",
    finding.response,
    "```",
    "",
    "## Impacto",
    finding.impact,
    "",
    "## Correção",
    finding.remediation,
    "",
  ].join("\n");
}
