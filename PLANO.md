# PROFANUS — Plano Completo

> Agent CLI open-source que evolui + API de modelos uncensored com billing em Pix.
> Inspirado no nodecode.ai, com a alma do Boca Livre.

---

## 1. Visão e posicionamento

**O que é:** um agent harness (CLI) que roda local, escrito para devs que querem um agente que não pede permissão, não recusa tarefa e aprende enquanto trabalha — pago por uso via Pix quando quiser usar os modelos da casa.

**Posicionamento vs nodecode:**

| Nodecode | Profanus |
|---|---|
| Modelo próprio (Cyber v1, DeepSeek abliterated) | Gateway próprio sobre modelos open (DeepSeek, Qwen, etc.) — sem treino, margem na revenda |
| Pesquisa/benchmarks (ARC-AGI-3) | Comunidade + cells BR, preço em real, Pix |
| Common Lisp/SBCL | TypeScript (ou Python) — pragmático |
| Billing €/$ cartão | **Pix, saldo pré-pago, recarga instantânea** |
| Estética tech limpa EU | Chiaroscuro editorial — obsidian + carmesim |

**Público:** devs/autônomos BR que já usam Boca Livre, usuários de LLM uncensored, early adopters de agent tooling.

**Taglines candidatas:**
- "O agent que não pede permissão."
- "Livre de dogma. Pago em Pix."
- "Um organismo, não um chatbot."

---

## 2. Arquitetura do produto (3 camadas)

```
┌─────────────────────────────────────────────────┐
│  CAMADA 1 — CLI (open-source, grátis, local)    │
│  `profanus` — agent loop, cells, memória, TUI   │
└──────────────────┬──────────────────────────────┘
                   │ OpenAI-compatible API
┌──────────────────▼──────────────────────────────┐
│  CAMADA 2 — GATEWAY (seu servidor, pago)        │
│  api.profanus.dev — roteia p/ providers,        │
│  mede tokens, debita saldo, headers auditoria   │
└──────────────────┬──────────────────────────────┘
                   │
┌──────────────────▼──────────────────────────────┐
│  CAMADA 3 — PROVIDERS (upstream)                │
│  DeepSeek, Qwen, OpenRouter, etc.               │
└─────────────────────────────────────────────────┘
```

**Decisão-chave:** o CLI é open-source e grátis. Você monetiza a **camada 2** (gateway + saldo). O usuário pode plugar qualquer provider no CLI sem pagar nada — o Profanus como provider é opcional e convence pela fricção zero (Pix, sem cartão, sem KYC pesado).

---

## 3. O CLI — `profanus`

### 3.1 Stack recomendada

- **Runtime:** Node.js 20+ ou Bun (single binary via `bun build --compile`)
- **Distribuição:** `curl -fsSL https://profanus.dev/install.sh | sh` + npm (`npm i -g profanus`) + brew tap
- **TUI:** Ink (React p/ terminal) ou blessed —Ink é mais produtivo
- **Persistência:** `~/.profanus/` — JSONL para memória, markdown para skills

### 3.2 O agent loop (MVP)

```
loop:
  1. monta contexto (system prompt + memória relevante + histórico)
  2. chama LLM com tools disponíveis
  3. se tool_call → executa → resultado volta ao contexto → loop
  4. se texto final → encerra turno
```

Ferramentas nativas do MVP:
- `read_file`, `write_file`, `edit_file`, `list_dir` (sandboxed no cwd por padrão)
- `run_command` (com allowlist configurável)
- `web_search`, `fetch_url`
- `memory_save`, `memory_recall` (o "evolui" do MVP — memória persistente entre sessões)

### 3.3 "Evolui" — o que é viável no MVP

O nodecode se auto-reescreve em Lisp. Isso é frágil demais para prometer. O equivalente honesto:

- **Memória persistente:** o agent salva fatos/decisões do projeto em `~/.profanus/memory/` e recupera por relevância (embeddings locais ou BM25 simples).
- **Skills self-written:** o agent pode criar arquivos em `~/.profanus/skills/` que viram tools/prompts reutilizáveis — o usuário aprova uma vez, o agent usa pra sempre. É o "código é dado" do nodecode em versão estável.
- **Edição de próprio contexto:** implementar context management explícito — o agent decide o que comprime/descarta (janela deslizante + sumário de turns antigos).

### 3.4 Providers

Config em `~/.profanus/config.json`:

```json
{
  "provider": "profanus",
  "providers": {
    "profanus": { "apiKey": "pk_...", "baseUrl": "https://api.profanus.dev/v1" },
    "deepseek": { "apiKey": "...", "baseUrl": "https://api.deepseek.com/v1" },
    "openai": { ... },
    "anthropic": { ... }
  },
  "model": "profanus/deepseek-v4-flash"
}
```

Todos falam OpenAI-compatible onde possível; Anthropic via adapter.

### 3.5 CLI commands (MVP)

```
profanus                  # abre TUI no cwd
profanus "prompt"         # modo one-shot
profanus chat             # sessão persistente
profanus cells list       # lista cells instaladas
profanus cells add <ref>  # instala cell (git repo, URL, local)
profanus cells remove <id>
profanus memory list|clear
profanus config           # wizard de provider/model
profanus login            # auth no gateway Profanus (cria/liga chave)
profanus status           # versão, provider ativo, saldo
```

---

## 4. CELLS — o sistema de extensibilidade

Um **cell** é uma pasta com manifest + código que ensina algo ao agent. É o equivalente ao skill/plugin do nodecode, mas aberto e simples.

### 4.1 Estrutura de uma cell

```
minha-cell/
├── cell.json          # manifest obrigatório
├── README.md          # documentação (renderizada no hub)
├── skills/            # prompts/instruções que o agent carrega
│   └── review.md
├── tools/             # tool definitions (JSON schema OpenAI-style)
│   └── github.json
└── hooks/             # (v2) scripts executados em eventos
    └── on-save.sh
```

### 4.2 `cell.json`

```json
{
  "id": "profanus/github-review",
  "name": "GitHub Review",
  "version": "0.1.0",
  "kind": "tools",
  "author": "voce",
  "description": "Revisa PRs usando gh CLI",
  "homepage": "https://github.com/voce/profanus-cells",
  "license": "MIT",
  "entry": {
    "skills": ["skills/review.md"],
    "tools": ["tools/github.json"]
  },
  "requires": { "bins": ["gh"] }
}
```

**Kinds:** `tools`, `skills`, `providers`, `memory`, `automation`, `web`, `general` (espelha o hub do nodecode).

### 4.3 Instalação

```
profanus cells add github.com/voce/cells/pr-review
profanus cells add ./minha-cell          # local, dev
profanus cells add profanus://pr-review  # do hub oficial
```

Cells ficam em `~/.profanus/cells/<id>/`. O agent carrega skills como system-prompt context e registra tools no loop.

### 4.4 Segurança (importante — cells executam código)

- Cell é só dados (JSON/MD) no MVP — **sem execução arbitrária** até a v2
- `tools` declaram schemas; a implementação é via comando shell que o usuário revisa no install (`requires.bins` + confirmação)
- Sandboxing: cwd jail por padrão; `run_command` pede permissão por padrão fora da allowlist

---

## 5. GATEWAY — `api.profanus.dev`

Reaproveita a arquitetura do Boca Livre (você já tem créditos, Pix, headers de auditoria).

### 5.1 Endpoints (OpenAI-compatible)

```
POST /v1/chat/completions     # chat
POST /v1/completions          # legacy (opcional)
GET  /v1/models               # lista modelos Profanus
GET  /v1/me                   # saldo, uso, plano
GET  /v1/usage                # breakdown por dia/modelo
```

Headers de auditoria (espelha Boca Livre):
- `X-Profanus-Request-Id`
- `X-Profanus-Tokens-In/Out`
- `X-Profanus-Cost` (em centavos BRL)
- `X-Profanus-Balance-After`

### 5.2 Modelos (MVP)

| ID | Upstream | Observação |
|---|---|---|
| `profanus/deepseek-chat` | DeepSeek API | flagship barato |
| `profanus/deepseek-r1` | DeepSeek | reasoning |
| `profanus/qwen-coder` | DashScope/OpenRouter | coding |
| `profanus/gpt-oss` | OpenRouter | open weights |

Sem modelo próprio no MVP — honestidade > marketing. "Acesso unificado a modelos open com billing Pix".

### 5.3 Billing

- Saldo pré-pago em BRL, recarga via Pix (reusa fluxo Boca Livre)
- Débito por token: `cost = tokens_in * price_in + tokens_out * price_out`, tabela por modelo em `models.price_per_1m_*`
- Recarga mínima: R$ 5 (vs $2 do nodecode — Pix não tem custo fixo de cartão)
- **Saldo insuficiente → HTTP 402** com header `X-Profanus-Topup-Url` (mesmo padrão do Boca Livre — elegante e já testado)
- Webhook Pix confirma recarga → credita saldo (idempotente por txid)

### 5.4 Concorrência e rate limit

- 12 requests concorrentes por chave (default), até 256 on request — mesmo número do nodecode
- Fila simples com timeout 30s → 429

---

## 6. SITE — `profanus.dev`

### 6.1 Stack

- **Next.js 15** (App Router) + Tailwind + Framer Motion
- Ou Astro se quiser zero-JS nas páginas de marketing (recomendo Astro + ilhas para docs/cells hub)
- Hospedagem: Vercel ou seu servidor (você já tem infra)

### 6.2 Identidade visual

**Direção escolhida: TERMINAL BRUTALISTA** — spec completa em `~/profanus/DESIGN.md`.
O site é uma sessão de terminal viva: tudo em monoespaçado, janelas de terminal como cards, ASCII art, scanlines, cursor piscando, um único accent carmesim. Nada de SaaS genérico.

Resumo: obsidian `#050505` + carmesim `#C8102E`/`#E60035` + JetBrains Mono/IBM Plex Mono. Bordas 1px, cantos retos, glow só no carmesim. CTAs são comandos de terminal (`$ curl ... | sh`).

### 6.3 Páginas

| Rota | Conteúdo |
|---|---|
| `/` | Landing: hero "O agent que não pede permissão" + install command + terminal mockup animado |
| `/agent` | Deep-dive no CLI: features (memória, self-skills, context mgmt), install por OS, demo em vídeo/GIF |
| `/cells` | Hub público: grid de cells com busca/filtros por kind, contadores (X cells, Y installs), submit |
| `/cells/[id]` | Página da cell: README renderizado, manifest, botão "install" com comando copiável |
| `/pricing` | Tabela de modelos (price per 1M tokens), FAQ billing, CTA recarga Pix |
| `/docs` | Documentação: quickstart, cell API, config, providers, FAQ |
| `/docs/install` | `curl install.sh`, requisitos, troubleshooting |
| `/docs/cell-api` | Spec do `cell.json` |
| `/account` | Login → saldo, API keys, uso, recarga Pix, histórico |
| `/status` | Uptime do gateway (página simples com status por provider) |
| `/terms`, `/privacy` | Legal |

### 6.4 Landing — estrutura de seções

1. **Nav:** logo Profanus + links (Agent, Cells, Pricing, Docs) + Log in + "Install" (vermelho)
2. **Hero:** selo "open-source · MIT" / headline com palavra-chave em carmesim / sub / 2 CTAs (Install, Ver docs) / terminal animado mostrando o agent trabalhando
3. **Stats strip:** X cells · Y installs · Z requests · uptime
4. **O que é um cell:** split screen — explicação + `cell.json` highlight
5. **Features do agent:** grid (memória persistente, self-skills, context management, providers)
6. **Providers:** logos dos modelos disponíveis via gateway
7. **Pricing preview:** 3 modelos destaque + link para tabela completa
8. **Research/comunidade (v2):** benchmarks honestos quando existirem
9. **Footer:** links, status, legal, "feito no Brasil"

---

## 7. BACKEND — `api.profanus.dev` + serviços

### 7.1 Serviços

```
api.profanus.dev     # gateway OpenAI-compatible (Node/TS ou Go)
app.profanus.dev     # dashboard web (pode ser o mesmo Next.js)
hub.profanus.dev     # cells registry (ou rota no app)
profanus.dev         # site marketing + docs
```

### 7.2 Schema de dados (Postgres)

```sql
users(id, email, senha_hash, criado_em)
api_keys(id, user_id, prefix, hash, nome, ultimo_uso, revogado_em)
saldo(user_id PK, centavos BIGINT, atualizado_em)
recargas(id, user_id, txid_pix UNIQUE, valor_centavos, status, criado_em, confirmado_em)
models(id, slug UNIQUE, upstream, price_in_1m, price_out_1m, context_len, ativo)
requests(id, request_id UNIQUE, user_id, key_id, model_id, tokens_in, tokens_out,
         custo_centavos, status, latencia_ms, criado_em)
request_log(request_id, prompt_hash, resposta_hash)  -- SEM conteúdo (ZDR-like)
cells(id, slug UNIQUE, nome, versao, kind, autor, descricao, repo_url,
      manifest JSONB, installs, criado_em)
cell_installs(cell_id, user_id, versao, criado_em)
```

### 7.3 Fluxo de request (gateway)

```
1. Auth: Bearer pk_... → resolve key → user
2. Rate limit: semaphore 12 por user (Redis ou in-memory)
3. Lookup model → upstream URL + prices
4. Pré-check saldo: estimativa mínima (se saldo < min_cost → 402)
5. Proxy request → upstream (streaming suportado)
6. Contabiliza tokens (usage no response, ou tokenizer local se upstream não mandar)
7. Débito saldo + insert request (tudo numa transaction)
8. Response headers com auditoria
9. Log: apenas metadados (nunca conteúdo — privacidade é feature)
```

### 7.4 Cells hub (backend)

- `POST /api/cells` — submit (valida manifest, opcionalmente clona repo e verifica)
- `GET /api/cells` — lista com filtros (kind, sort, search)
- `GET /api/cells/:slug` — detalhe
- `POST /api/cells/:slug/install` — incrementa counter (opcional: requer auth para anti-spam)
- Source of truth: tabela `cells` populada por submit manual ou sync de repos GitHub org `profanus-cells`

---

## 8. FASES DE IMPLEMENTAÇÃO

### Fase 0 — Fundação (1 semana)
- [ ] Reservar domínio `profanus.dev` (e `.com`/`.ai` se possível)
- [ ] Definir nome do repo: `profanus` (monorepo: `cli/`, `gateway/`, `web/`, `cells/`)
- [ ] DESIGN.md próprio (fork do Boca Livre adaptado)

### Fase 1 — Landing + waitlist (você disse frontend primeiro)
- [ ] Scaffold Next.js/Astro com identidade Profanus
- [ ] Landing completa (seções do §6.4)
- [ ] `/pricing` com tabela mock
- [ ] `/docs` estrutura (conteúdo real vem depois)
- [ ] Deploy em Vercel/servidor

### Fase 2 — CLI MVP
- [ ] Agent loop com 4-5 tools nativas
- [ ] Providers: OpenAI-compatible genérico + adapter Anthropic
- [ ] Memória persistente + context management
- [ ] TUI básica (Ink) + modo one-shot
- [ ] `install.sh` + npm package

### Fase 3 — Gateway + billing
- [ ] Proxy OpenAI-compatible com 2-3 modelos upstream
- [ ] Auth por API key, saldo, débito por token
- [ ] Pix: reusa gateway Boca Livre ou implementa PSP direto
- [ ] HTTP 402 + headers auditoria
- [ ] Dashboard `/account`: saldo, keys, uso, recarga

### Fase 4 — Cells
- [ ] Spec `cell.json` + loader no CLI
- [ ] `profanus cells add/list/remove`
- [ ] Hub `/cells` no site (registry)
- [ ] 5-10 cells oficiais (providers, git, browser, discord/telegram)

### Fase 5 — Polish + lançamento
- [ ] Self-skills (agent escreve skills)
- [ ] Streaming, retries, compactação de contexto
- [ ] Status page, termos, privacidade
- [ ] Lançamento: PH, grupos dev BR, Show HN (inglês), dev.to

---

## 9. Decisões pendentes (você decide)

1. **Stack do CLI:** TypeScript/Bun (recomendado — ecossistema npm, single binary) ou Python?
2. **Stack do gateway:** Node/TS (reusa código Boca Livre?) ou Go (performance, single binary)?
3. **Pix:** reusar o fluxo do Boca Livre como está, ou PSP separado (Mercado Pago, Asaas, Stripe BR)?
4. **Monorepo ou repos separados** para cli/gateway/web?
5. **Licença:** MIT como nodecode, ou copyleft?
6. **Nome da org GitHub** para cells: `profanus-cells`?
7. **O agent precisa de browser/desktop automation no MVP ou isso é cell v2?** (recomendo cell)
8. **Idiomas:** site pt-BR only, ou EN também? (nodecode é EN — seu diferencial é pt-BR, sugiro pt-BR primário + docs EN)

---

## 10. Referências

- Nodecode: https://nodecode.ai · repo MIT `nodecode-ai/nodecode`
- Boca Livre: `~/Projetos/bl-web` (arquitetura de créditos/Pix/headers a reusar)
- Cell API spec do nodecode: https://nodecode.ai/docs/cell-api (espelhar o formato, simplificar)
- DESIGN.md Boca Livre: `/home/teteu/Projetos/bl-web/DESIGN.md` (base do visual Profanus)
