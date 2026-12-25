# Profanus — plano de correções (04/12/2026)

Documento de trabalho para orquestração por subagentes. Base: verificação feita em
04/12/2026 no repo `/home/teteu/Projects/profanus` e em produção
(`https://profanus.com.br`). Nada aqui é estimativa: cada item tem arquivo, evidência e
critério de aceite. O que depende de decisão do dono está marcado.

**Como usar:** entregar este documento inteiro ao orquestrador (Ergo). Ele deve começar
pela seção 0 (linha de base) antes de tocar em qualquer arquivo.

---

## Sumário executivo

O núcleo está sólido: com Postgres efêmero e as envs do CI, o app faz **216 de 230
testes, 0 falhas**; `tsc --noEmit` está limpo; `npm audit --omit=dev` dá **0
vulnerabilidades**; os headers de produção estão corretos (CSP com nonce, HSTS,
X-Frame DENY, nosniff, referrer no-referrer).

O que está ruim é a costura:

1. **Produção não roda o branch principal.** A rota `/p/<token>` responde em produção,
   existe em `deploy/2026-12-04` e em `feat/fase3-consolidacao`, e **não existe** em
   `integ/pilot-2026-12-03`. O `BUILD_SHA` do healthz é gravado à mão no release, então
   não identifica o commit no ar.
2. **O worker é flaky**: `node --test` falha de forma diferente a cada execução com o
   mesmo banco; isolado, passa.
3. **O portal responde 200 para token inválido** (“Link inválido, expirado ou
   revogado”) — soft-404; `/p/` não está no robots.
4. **A metade “acesso” do produto não está no fluxo**: o motor pede `--accounts`, o app
   não coleta, o worker não passa. IDOR/BFLA/JWT/CSRF saem “não testado”.
5. **Jurídico no ar com placeholders** (razão social/CNPJ, prazos, provedor,
   encarregado) e **retenção vendida sem expurgo**.
6. **Cobrança incoerente**: “R$ 99/mês” hardcoded, `subscriptions` morta, sem gateway
   Pix; crédito entra por `/api/admin/credits`.

---

## 0. Contexto e linha de base (ler antes de tocar em código)

Repo: `/home/teteu/Projects/profanus` (monorepo).

- `PTAAS/app` — Next.js 15 (App Router), React 19, TypeScript strict, Drizzle,
  Postgres com RLS.
- `PTAAS/engine` — motor Python (E0–E5); roda por SSH no host `tisme` ou offline com
  fixtures.
- `PTAAS/worker` — worker Node da fila de runs (Postgres → motor → callback HMAC).
- `PTAAS/deploy` — Caddy, systemd, nftables, backups.

Produção: `https://profanus.com.br`; `/api/healthz` diz `build.sha=8ef5d35`.

**Fato crítico:** o sha do healthz **não é confiável**. O runbook manda gravar
`BUILD_SHA`/`BUILD_AT` à mão no release (`deploy/build-info.sh` exige repo git e o
release não tem). Além disso, `/p/<token>` responde em produção, mas não existe no
`integ/pilot-2026-12-03`.

Worktrees existentes (`git worktree list`):

| worktree | commit | branch | tem `/p`? |
|---|---|---|---|
| `/home/teteu/Projects/profanus` | `6442326` | `integ/pilot-2026-12-03` | não |
| `/home/teteu/arquivo/profanus-projetos/worktrees/fase3` | `a80e1cf` | `feat/fase3-consolidacao` | sim |
| `/home/teteu/arquivo/profanus-projetos/worktrees/fix` | `c495898` | `fix/pentest-2026-11-30` | não |
| `/home/teteu/arquivo/profanus-projetos/worktrees/wt-sem1` | `28eabf1` | `bot/sem1-portal` | sim |
| `/home/teteu/wt-deploy` | `20dee06` | `deploy/2026-12-04` | sim (produção; rodapé AbacatePay) |

O worktree `/home/teteu/wt-legal` foi removido durante a análise; o branch
`deploy/2026-12-04` foi reaberto em `/home/teteu/wt-deploy`. O commit `20dee06`
adiciona contato e CNPJ ao rodapé (exigência da AbacatePay); o `integ` tem o mesmo
commit como `6442326`.

Há trabalho concorrente: durante a análise, commits novos apareceram no integ
(`3af63ca`, `7176792`). Nunca reverta commit alheio.

### Tarefa 0 (antes de tudo)

1. `git worktree list`; `git log --oneline -5` em cada worktree.
2. Verificar se `deploy/2026-12-04` contém o integ:
   `git merge-base --is-ancestor integ/pilot-2026-12-03 deploy/2026-12-04`.
3. No host de produção (se houver SSH `tisme`), ler `/srv/profanus/DEPLOYED` e
   `/srv/profanus/releases/<rel>/BUILD_SHA`; comparar com os branches.
4. Registrar a linha de base em `BASELINE.md` no worktree de trabalho: branch, commit,
   sha do release, o que está no ar, o que não está.
5. Escolher a base de trabalho: **`deploy/2026-12-04`** em
   `/home/teteu/wt-deploy` (tem o portal, o texto legal novo e o rodapé com contato/CNPJ)
   e, ao final, propor o merge para o integ.

---

## 1. Regras

- **NÃO** faça deploy, **NÃO** reinicie systemd/Caddy, **NÃO** toque em
  DNS/Cloudflare, **NÃO** altere `/etc`.
- **NÃO** commite direto em `integ/pilot-2026-12-03` nem em `main`; cada subagente usa
  um worktree e um branch `fix/<tema>-2026-12-04` a partir da base escolhida.
- Commits atômicos: um item = um commit (ou uma série pequena e coerente).
- Toda correção precisa de teste que falha antes e passa depois (quando aplicável).
- **NÃO** invente dados de negócio (CNPJ, preços, prazos). Se depender de decisão do
  dono, marque `DECISÃO NECESSÁRIA` e proponha opções.
- **NÃO** refatore além do escopo; **NÃO** reescreva a landing; **NÃO** mexa em copy
  fora dos itens.
- Preserve o estilo do repo (comentários em PT-BR, `node:test`/`unittest`, Drizzle, RLS
  por tenant, HMAC A2).

---

## 2. Como verificar

### App (com Postgres efêmero)

```bash
export NODE_ENV=test
export PROFANUS_HMAC=ci-only-hmac-not-a-secret-0000000000000000
export PROFANUS_ENGINE_REMOTE=offline
export PROFANUS_EVIDENCE_DIR=/tmp/profanus-ev
mkdir -p "$PROFANUS_EVIDENCE_DIR"
cd /home/teteu/Projects/profanus/PTAAS/app
eval "$(scripts/ephemeral-pg.sh)"     # exporta DATABASE_URL e RLS_DATABASE_URL
node scripts/migrate.mjs              # aplica 0001..0018 + policies
npm run typecheck
npm test                              # 230 testes; alvo: 0 fail
# no fim: eval "$PG_STOP_CMD"
```

### Worker (mesmo DATABASE_URL)

```bash
cd /home/teteu/Projects/profanus/PTAAS/worker
node --test                           # 24 testes; hoje flaky
```

### Engine (sem DB; browser é o teste lento)

```bash
cd /home/teteu/Projects/profanus/PTAAS/engine
python3 -m unittest discover -s tests -t .
```

### CI local completo (build + smoke + Lighthouse; pesado)

```bash
cd /home/teteu/Projects/profanus/PTAAS/app && bash scripts/ci.sh
```

### Produção (somente leitura)

```bash
curl -sS -o /dev/null -w '%{http_code}\n' https://profanus.com.br/p/x
curl -sS -o /dev/null -w '%{http_code}\n' https://profanus.com.br/rota-que-nao-existe
curl -sSI https://profanus.com.br/ | grep -i -E 'cache-control|content-security-policy'
npm audit --omit=dev
```

---

## 3. Fatos já verificados (não re-descobrir)

- App com DB e envs do CI: **216/230 passam, 0 falham, 14 skip**.
- `tsc --noEmit`: limpo.
- `npm audit --omit=dev`: **0 vulnerabilidades**. Com dev: 4 moderate (esbuild dev
  server via `drizzle-kit`) — dev-only.
- Produção: CSP com nonce, HSTS, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy: no-referrer`; `/admin` 307; `/api/admin/overview` e `/api/runs`
  401; login 5×401 → 429 (lockout).
- `/p/token-inválido` → **200** (soft-404); rota inexistente comum → **404**.
- Worker com DB: falhas diferentes em execuções diferentes; isolado passa;
  `--test-concurrency=1` não resolve.
- `test_browser` do engine: 13 testes, **44 s**; `discover` completo > 120 s.
- Home e `/api/healthz` com `cache-control: no-store`.
- Gitleaks: 65 findings, quase todos em `.next*`, `tmp/`, `mock.ts`, testes e
  `.env.example` (placeholder). `.env` real está no `.gitignore`.

---

## 4. Itens

### P0 — correções pequenas, alto impacto

#### P0.1 Worker determinístico

**Falha:** `node --test` em `PTAAS/worker` falha de forma diferente a cada execução com
o mesmo banco (ex.: “portão não-ok no claim…” e “recover: done sem evidência…”);
isolados passam; `--test-concurrency=1` não resolve.

**Correção:** isolar o estado por arquivo de teste (schema próprio ou `TRUNCATE` das
tabelas usadas no setup/teardown), sem depender de ordem; garantir que
`recover.test.mjs` e `tests/worker.test.mjs` não compartilham linhas.

**Aceite:** `node --test` duas vezes seguidas no mesmo DB → 0 fail nas duas; e também
com `--test-concurrency=1`.

#### P0.2 Portal com 404 de verdade

**Falha:** `PTAAS/app/app/p/[token]/page.tsx` renderiza “Link inválido, expirado ou
revogado” com HTTP **200** (hoje em produção e no branch `deploy/2026-12-04`).

**Correção:** chamar `notFound()` quando o token não resolver (ou responder 404),
mantendo 200 para token válido; adicionar `/p/` a `privatePaths` em
`PTAAS/app/app/robots.ts`.

**Aceite:** token inválido → 404; token válido → 200; `robots.txt` contém
`Disallow: /p/`.

**Nota:** essa rota **não existe** no integ; se a base for o integ, portar primeiro do
`deploy/2026-12-04`.

#### P0.3 Mensagem do HMAC

**Falha:** `PTAAS/app/lib/hmac.ts:87` diz `PROFANUS_HMAC_SECRET is not configured`,
mas o código aceita `PROFANUS_HMAC ?? PROFANUS_HMAC_SECRET` (linhas 34–35).

**Correção:** a mensagem deve citar `PROFANUS_HMAC` (e o fallback, se quiser).

**Aceite:** teste que apaga as duas variáveis verifica a mensagem; teste que define só
`PROFANUS_HMAC` passa.

#### P0.4 Cache da home

**Falha:** `cache-control: no-store` na landing pública (e no healthz), então
Cloudflare e browser não cacheiam nada.

**Correção:** investigar por que está `no-store` (nonce/CSP/middleware). Se o nonce
exigir HTML dinâmico, cachear só os assets e documentar; se não, aplicar
`s-maxage`/`stale-while-revalidate` na landing, mantendo CSP por request.

**Aceite:** decisão documentada; se cachear, `curl -I /` mostra o header e o nonce
continua único por resposta.

#### P0.5 Suíte do engine lenta

**Falha:** `test_browser` sozinho leva 44 s; `discover` completo passa de 120 s.

**Correção:** marcar os testes de browser como opt-in
(`@unittest.skipUnless(os.environ.get("PROFANUS_BROWSER") == "1", ...)`) e garantir
que o CI os rode num job separado; ou reduzir timeouts. Não perder cobertura.

**Aceite:** `discover` sem browser < 120 s; job de browser roda os 13 testes.

#### P0.6 SCA/SAST no CI

**Falha:** `.github/workflows/ci.yml` não roda audit/SAST/SCA; `.gitleaks.toml` existe,
mas não é usado no CI. Triplescan local acusou 65 findings de Gitleaks, quase todos em
`.next*`, `tmp/`, `mock.ts`, testes e `.env.example` (placeholder).

**Correção:** adicionar ao CI `npm audit --omit=dev --audit-level=high`; rodar Gitleaks
com allowlist para build/tests/fixtures; opcionalmente Semgrep/OSV se já houver binário
no runner.

**Aceite:** CI verde e sem ruído; finding real ainda falha.

#### P0.7 Código morto `crypto`

**Falha:** `PTAAS/app/lib/crypto.ts` só é importado por `app/tests/crypto.test.ts`;
`PROFANUS_KEY` é obrigatório no `.env.example` para uma função que ninguém usa.

**Correção:** remover `crypto.ts` + teste + variável do exemplo **ou** usar de fato
(ex.: cifrar credenciais do F2). Decidir e documentar.

**Aceite:** build/test verdes; `.env.example` sem variável órfã.

#### P0.8 Working tree do integ

**Falha:** `PTAAS/app/lib/deception.ts`, `tests/deception.test.ts`, mudanças em
`middleware.ts`, `footer.tsx`, `nav-dock.tsx` não estavam commitadas; produção não as
tinha. O `contato@`/WhatsApp não aparecia no HTML de produção.

**Feito em 04/12:** o rodapé (contato, WhatsApp, CNPJ) foi commitado (`6442326` no
integ, `20dee06` no deploy) e publicado; produção em `20dee06`, com `DEPLOYED` e
healthz coerentes. Falta a parte de deception.

**Correção (restante):** revisar a mudança de deception (principalmente
`isLimitExempt`, que pode isentar rate limit demais), testar e commitar num branch; o
dono decide se entra no próximo release.

**Aceite:** `deception.test.ts` verde; `git status` limpo no worktree.

---

### P1 — produto

#### P1.1 Contas do F2 (IDOR/BFLA/JWT/CSRF)

**Falha:** o motor exige `--accounts` (`PTAAS/engine/cli.py:246`), mas o app/worker não
têm nenhuma menção a `accounts`; `assets` e `run_requests` não guardam credenciais.
Resultado: em run do SaaS, o F2 sai “não testado” — e o marketing vende 10 classes.

**Correção (desenho mínimo):**

1. migração: `run_requests.accounts` (jsonb cifrado com `PROFANUS_KEY` ou tabela
   `run_request_accounts`), com dois papéis e marcador por conta;
2. UI no pedido de run (e/ou no asset) para o cliente informar as 2 contas;
3. `PTAAS/app/lib/run-requests.ts` inclui as contas no `scope.json`
   (`scope.accounts`) e o worker passa `--accounts <arquivo>` ao engine;
4. `PTAAS/engine/profanus/scope.py` aceita `accounts` e `cli.py` lê o arquivo;
5. cobertura: quando não houver contas, o relatório diz “Não testado: precisa de 2
   contas com marcador” (nunca “Passou”).

**Aceite:** teste e2e com 2 contas → acha IDOR/BFLA; sem contas → cobertura “não
testado”; nenhum segredo em claro no banco/log.

#### P1.2 Convite de time

**Falha:** `users` tem `role`, mas não há rota/UI de convite; cada org nasce com 1
usuário.

**Correção:** convite por e-mail (token, expiração), aceite, papel; RLS por org.

**Aceite:** convidar 2º usuário → aceite → mesma org, sem vazamento entre tenants.

---

### P2 — decisão do dono (preparar, não inventar)

- **P2.1 Jurídico:** `PTAAS/app/content/legal/terms-2026-12-02.md` e
  `privacy-2026-12-02.md` têm placeholders: razão social/CNPJ, papel
  controlador/operador, prazos de retenção, provedor de hospedagem, canal do
  encarregado. O deploy tem `a80e1cf` (“sem aviso de minuta”), mas os placeholders
  continuam. Propor texto com os dados que o dono fornecer; versionar (nova linha em
  `terms_versions`, novo `terms-<data>.md`).
- **P2.2 Retenção:** planos vendem 90/180/365 dias; não há job de expurgo. Implementar
  job (worker/cron) + política alinhada à privacidade.
- **P2.3 Cobrança:** `/precos` vende “R$ 99/mês” com valores hardcoded em
  `PTAAS/app/app/precos/plans.ts`; `subscriptions` não é usada; não há gateway Pix (o
  comentário em `app/api/credits/route.ts` diz “compras nascem no gateway (F2)”).
  Decidir: pacote de créditos com Pix manual + NF, ou checkout Pix/assinatura.
- **P2.4 www:** `www.profanus.com.br` sem A/AAAA (apex 200, www 000) —
  operador/Cloudflare.
- **P2.5 MCP:** `PTAAS/docs/LANCAMENTO.md` promete `scan/deliver/diff/follow-up` por
  MCP; não há servidor MCP. Implementar ou remover da copy.
- **P2.6 Observabilidade:** sem Sentry/uptime/status page; só healthz + timers. Propor
  mínimo (uptime externo + alerta de erro) e o que depende de conta.
- **P2.7 LICENSE:** repo público `voidFrance/profanus` sem `LICENSE`; se for abrir o
  código, escolher licença.

---

## 5. Subagentes (sugestão)

Cada um: worktree próprio em `/home/teteu/wt-<tema>`, branch
`fix/<tema>-2026-12-04`, base `deploy/2026-12-04`. Nenhum toca arquivo do outro.

| subagente | item | arquivos |
|---|---|---|
| S1 | P0.1 | `PTAAS/worker/tests/*.mjs`, `PTAAS/worker/recover.test.mjs`, `worker/index.mjs` |
| S2 | P0.2 | `PTAAS/app/app/p/[token]/**`, `PTAAS/app/app/robots.ts` |
| S3 | P0.3 + P0.7 | `PTAAS/app/lib/hmac.ts`, `PTAAS/app/lib/crypto.ts`, `.env.example`, testes |
| S4 | P0.4 | `PTAAS/app/middleware.ts`, `next.config.ts`, `app/page.tsx`, headers/CSP |
| S5 | P0.5 | `PTAAS/engine/tests/test_browser.py`, `engine/profanus/browser.py`, CI job |
| S6 | P0.6 | `.github/workflows/ci.yml`, `.gitleaks.toml` |
| S7 | P0.8 | `PTAAS/app/lib/deception.ts`, `tests/deception.test.ts`, `middleware.ts`, `footer.tsx` |
| S8 | P1.1 | migração + `PTAAS/app/db/schema.ts`, `lib/run-requests.ts`, UI do pedido, `worker/index.mjs`, `engine/cli.py`, `engine/profanus/scope.py`, `engine/profanus/access.py` |
| S9 | P1.2 | migração users/invites, rotas `app/api`, UI, e-mail Resend |

**Dependências:** S8 depende de S3 (crypto/`PROFANUS_KEY`) se cifrar contas; S2 depende
de a base conter o portal; S7 e S4 tocam `middleware.ts` — coordenar (um depois do
outro ou escopos separados).

---

## 6. Definition of done

- `BASELINE.md` escrito com o commit real de produção e a base escolhida.
- `typecheck`, `npm test` (0 fail), worker `node --test` duas vezes (0 fail), engine
  `discover` < 120 s (browser em job separado).
- Cada item com commit, teste e evidência antes/depois no relatório.
- `git status` limpo em cada worktree; nenhum commit em integ/main.
- Relatório final: tabela item → status → commit → evidência → o que ficou para o dono.
- Nenhum deploy feito; nenhuma mudança em produção.

---

## 7. O que NÃO fazer

- Não rodar `systemctl`, deploy, rsync, Caddy, Cloudflare, DNS.
- Não rotacionar/alterar segredos de produção.
- Não apagar dados de produção.
- Não “consertar” o integ ignorando que produção roda outro branch.
- Não inventar CNPJ, preço, prazo ou texto jurídico.
- Não transformar a landing em “pentest automatizado” nem mexer na copy sem o dono.

---

## Anexo A — Evidências da verificação (04/12/2026)

| verificação | resultado |
|---|---|
| `npm run typecheck` | limpo |
| `npm test` (Postgres efêmero, envs do CI) | 216 pass / 230, 0 fail, 14 skip |
| `node --test` (worker, com DB) | 21 pass / 24, 1 fail, 2 skip — falha diferente entre execuções |
| `unittest discover` (engine) | > 120 s; `test_browser` isolado: 13 testes, 44 s, OK |
| `npm audit --omit=dev` | 0 |
| `npm audit` (com dev) | 4 moderate (esbuild/drizzle-kit) |
| Gitleaks (triplescan) | 65 findings; ruído de `.next*`, `tmp/`, testes, `.env.example` |
| Semgrep / OSV | não instalados no host (UNRESOLVED) |
| `GET /p/x` | 200 (soft-404) |
| `GET /rota-que-nao-existe` | 404 |
| `GET /admin` | 307 |
| `GET /api/admin/overview` | 401 |
| `GET /api/runs` | 401 |
| `POST /api/auth/login` (5× senha errada) | 401, 401, 401, 401, 401, depois 429 |
| `GET /` | `cache-control: private, no-cache, no-store...` |
| headers | CSP nonce, HSTS, X-Frame DENY, nosniff, referrer no-referrer |

## Anexo B — O que já está bom (não regredir)

- 216/230 testes do app verdes com DB; `tsc` limpo.
- Argon2id com parâmetros OWASP; CSRF + same-origin; RLS por tenant; callback HMAC
  com nonce; egress com classes; E4 com `Witness` + controlo negativo.
- Headers de produção corretos; rate limit de login funcionando; APIs fechadas sem
  sessão.
- `/p/<token inválido>` tem mensagem clara (só o status está errado); o caminho de
  token válido não foi exercitado nesta verificação.

## Anexo C — Decisões que o dono precisa tomar

1. Base de trabalho: `deploy/2026-12-04` (recomendado) ou portar o portal para o
   `integ` primeiro?
2. Modelo comercial: pacote de créditos (Pix manual + NF) ou assinatura com checkout?
3. Entidade jurídica: razão social/CNPJ para os Termos; prazos de retenção; provedor
   de hospedagem; canal do encarregado.
4. Retenção: 90/180/365 dias por plano (como está na copy) ou outro prazo?
5. MCP: implementar ou remover da copy?
6. Licença do repo público: qual?
