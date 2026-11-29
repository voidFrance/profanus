# Redesign do console — Fase 1: referências, diagnóstico e plano de tokens

29/11/2026. Base para o redesign do console (`app/(app)/*`). Pesquisa feita por busca web.
**Limite de verificação:** a rede do ambiente bloqueou a leitura das páginas completas;
os padrões abaixo vêm de resultados de busca das documentações oficiais (URLs listadas),
não de capturas de tela. O que não foi possível verificar está marcado.

## 1. Sistemas pesquisados e o padrão que adaptamos

| # | Sistema | Fonte (documentação oficial) | Padrão concreto | Onde entra no Profanus |
|---|---|---|---|---|
| 1 | **Snyk** | docs.snyk.io → prioritize-issues-for-fixing/reachable-vulnerabilities; risk-score | Priorização com **sinais lado a lado** (CVSS, EPSS + percentil, KEV, reachability) e *call path* no detalhe | Faixa de sinais no topo do detalhe do achado (CWE · CVE · CVSS · EPSS · KEV · confiança), só com os sinais que existem no dado |
| 2 | **Semgrep** (Supply Chain) | docs.semgrep.dev → semgrep-supply-chain/findings; triage-and-remediation | Aba padrão **"Priority"** com regra explícita (crítica/alta + alcançável) e contagem por aba; estado "não analisado" ≠ "inalcançável" | Filtros da lista com contagem e um filtro "Prioritários" (crítica + alta) |
| 3 | **Aikido** | help.aikido.dev → sast-autotriage; blog autotriage | Fluxo em estados **Detectado → Triado (com justificativa) → Corrigido** | Cadeia de verificação no detalhe: cada filtro do motor (supressão, dedup, alcance, faixa de versão, reprodução) com passou/falhou e motivo, quando o achado traz `gate_log` |
| 4 | **Wiz** | wiz.io → lp/wiz-security-graph; academy/attack-path-analysis | **Caminho de ataque da esquerda para a direita**, um nó por etapa com tipo e severidade (layout exato não verificado) | Cadeia da varredura: alvo → coleta → superfície → dependências → teste → confirmação → relatório, ligada ao achado |
| 5 | **HackerOne** | docs.hackerone.com → organizations/severity; CVSS 3.0/4.0 | Severidade com CVSS e nota quando o valor é **ajustado ao ativo** | CVSS mostrado com a versão e a origem (motor), nunca inventado |
| 6 | **Sentry** | docs.sentry.io → issues/issue-details; suspect-commits | Página da issue com **bloco técnico inline** ligado ao código (frames in-app, commit suspeito) | Blocos de PoC (pedido/resposta) com cabeçalho técnico, numeração de linha e realce da linha que prova o achado |
| 7 | **Stripe Workbench** | stripe.com/blog → workbench-a-new-way-to-debug… | **Inspector**: JSON bruto ao lado da vista amigável | "Detalhe técnico" passa a ser um inspector JSON com cópia |
| 8 | **Linear** | linear.app/blog → how-we-redesigned-the-linear-ui | Tema gerado de **poucas variáveis** (base, acento, contraste), em LCH | Tokens de superfície derivados de uma base neutra + acento único (ember) |
| 9 | **Raycast** | manual.raycast.com → keyboard-shortcuts; action-panel | Ação primária com **atalho visível à direita** (`kbd`) | Atalhos `g` + `d/a/r/f` na navegação, `j/k` nas listas, `kbd` discretos |
| 10 | **Vercel Geist** | vercel.com/geist; /geist/materials | Materiais definidos (raio, preenchimento, borda) como sistema | Escala de superfícies e bordas hairline em tokens |

Não verificados (sem evidência suficiente nesta pesquisa): Pentest-Tools, ProjectDiscovery
Cloud, Escape, Intruder, XBOW, Cloudflare Radar/Zero Trust e Datadog.

## 2. Diagnóstico do console atual

| Tela | Hoje | Gap face às referências |
|---|---|---|
| Lista de achados | Badge só com contorno; botão "Abrir →" por linha; 4 colunas | Linha inteira clicável, coluna CWE, idade, confiança; contagem por filtro e filtro "Prioritários" (Semgrep); navegação `j/k` (Linear/Raycast) |
| Detalhe do achado | Pedido/resposta em `<pre>` simples; impacto/correção em cartões; JSON colapsado | Faixa de sinais (Snyk); blocos de código com cabeçalho, nº de linha, realce e cópia (Sentry); cadeia de verificação (Aikido); inspector JSON (Stripe) |
| Varredura | Lista de fases com estado | Linha do tempo com barra de duração, horários em mono, telemetria viva das fases (War Room) |
| Painel | 3 métricas + listas | Alternância **Dev ↔ CEO**: fila acionável vs. exposição por severidade e alvos em risco |
| Global | Sem atalhos, skeletons genéricos de blocos | Atalhos com `kbd`; skeletons fiéis a cada layout; estados vazios úteis; erro com "tentar de novo" |

## 3. Plano de tokens

- **Superfícies** (derivadas do void): `surface-base` (#050506), `surface-elevated` (#0b0b0e),
  `surface-subtle` (#111116), `surface-interactive` (#18181f); bordas `hairline` (#23232b) e
  `strong` (#353542). Sem sombras; profundidade só por superfície + borda de 1px.
- **Severidade** (só severidade usa estas cores): critical #ef4444, high #ff7a45, medium #f5b83d,
  low #5cdbd3, info #8e8e98. Badge: quadrado de cor + rótulo mono, fundo a 12%.
- **Estado**: verified/ok #22c55e, running #f59e0b, fixed #22c55e (rótulo distinto), error #ef4444.
- **Diff**: add #22c55e a 10% de fundo, del #ef4444 a 10%, linha de prova com barra ember.
- **Tipografia**: Geist para UI e títulos; Geist Mono para CWE, CVSS, endpoints, métodos HTTP,
  hashes, horários e payloads; `tabular-nums` em todos os números.
- **Raios**: 4 (chips), 6 (controlos), 8 (painéis). Espaçamento em grelha de 4px.

## 4. O que não entra (sem dados no backend)

- **Achados bloqueados / pay-per-finding com teto de gasto**: a base não tem preço por achado,
  saldo nem estado de desbloqueio. Fazer a tela agora seria um mock. Precisa de modelo de dados
  (créditos, preço por severidade, `unlocked_at`) antes.
- **Impacto financeiro no modo CEO**: não há valores em BRL associados a achados; o modo CEO
  mostra exposição (severidade, alvos, tempo em aberto), não estimativas de perda.
