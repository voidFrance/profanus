# QA — Profanus (Wave 2)

Dono: W09. Data: 28/11/2026 (UTC). Repo: `/home/teteu/profanus/PTAAS`.
Âmbito: fecho de QA da Wave 2 — CI local, fluxo HTTP real, matriz de rotas,
1440/390, reduced-motion, teclado e revisão dos testes existentes.

Comando único:

```bash
cd /home/teteu/profanus/PTAAS && bash app/scripts/ci.sh
```

Resultado desta execução: **CI OK** (`exit 0`), log em
`/tmp/opencode/w09-ci-20261128-201838/`. Porta de smoke `3210`; o servidor é
derrubado no fim e a porta fica livre (verificado com `ss`).

---

## 0. Veredicto

| Gate | Resultado | Números |
|---|---|---|
| `npx tsc --noEmit` | PASSA | 0 erros |
| `node --test tests/*.test.ts` (NODE_ENV=test) | PASSA | 84 testes: 75 pass, 0 fail, 9 skip justificados (§5) |
| `python3 -m pytest -q` (engine) | PASSA | 85 testes, 0 fail |
| `next build` (produção) | PASSA | 30 rotas (17 API + 13 páginas), middleware 36,7 kB |
| Smoke HTTP (`next start -p 3210`) | PASSA | 18 checks de status + redirect `/dashboard → /login` |
| Fluxo registo→login→alvo→run→worker→achado→`.md` | PASSA | 4 achados, relatório 6 724 bytes (§3) |
| 1440 × 900 | PASSA | 11 ecrãs sem overflow horizontal; 0 erros de consola |
| 390 × 844 | PASSA | 11 ecrãs sem overflow da página; tabelas com scroll interno; 0 erros |
| reduced-motion | PASSA | 0 animações, `--motion-dur-3: 0s`, screenshots idênticos (§4.1) |
| teclado | PASSA com ressalvas | ordem de foco, skip link, Enter no login e download por teclado (§4.2) |
| axe (WCAG 2 A/AA) | 2 violações reais | contraste no dashboard e `<pre>` sem foco na landing (§6) |

Este documento não tem campos por preencher.

Ambiente: Node 26.12.0, npm 12.2.1, Python 3.14.8, Postgres 16 em
`127.0.0.1:5433` (role `rls`, BD `profanus`; **atualizado 29/11/2026: o role `rls` é LOGIN NOBYPASSRLS, senha `profanus`** — as políticas RLS aplicam-se de facto, por isso os resultados de `tests/rls.test.ts` e `tests/credits.test.ts` podem mudar face ao registo acima, que assumia superuser/BYPASSRLS; `app/scripts/e2e.sh` corre `app/db/grants.sql` como `profanus` antes do E2E), `PROFANUS_ENGINE_REMOTE=offline`
(fixtures; sem rede externa).

Estado da BD **no arranque**: 4 orgs, 0 assets, 0 runs, 0 findings. Os runs/achados
de seed referidos no pedido não estavam presentes. O fluxo W09 criou 3 runs e 12
achados reais (`ev/runs/`); no fim: 11 orgs, 12 users, 3 assets, 3 runs, 12
findings, 66 evidence.

---

## 1. CI — etapa a etapa

| # | Etapa | Comando | Resultado | Prova |
|---|---|---|---|---|
| 1 | Tipos | `cd app && npx tsc --noEmit` | 0 erros | `1-typecheck.log` |
| 2 | Testes app | `NODE_ENV=test node --test tests/*.test.ts` | 75 pass / 9 skip / 0 fail | `2-app-tests.log` |
| 3 | Engine | `cd engine && python3 -m pytest -q` | 85 pass | `3-engine-pytest.log` |
| 4 | Build | `NODE_ENV=production npx next build` | OK, 30 rotas | `4-next-build.log` |
| 5a | Smoke | `next start -p 3210` + 18 checks | todos OK | `5-next-start.log` |
| 5b | E2E | `BASE_URL=… node --test tests/e2e.flow.test.ts` | 1 pass | `5-e2e.log` |

Notas de operação:

- O CI lê `DATABASE_URL` e `PROFANUS_HMAC` de `app/.env` sem fazer `source` do
  ficheiro (o `NODE_ENV=development` do `.env` não contamina build/testes).
- Antes da etapa 2, o CI apaga apenas as chaves `register:%` e `login:%` de
  `rate_limits`. Sem isto, execuções repetidas do teste de registo duplicado
  apanhavam 429 do limite por IP (observado: `429 !== 201` na 2.ª execução).
  Não apaga dados de tenant.
- `PROFANUS_EVIDENCE_DIR=$REPO/ev/runs` é comum ao worker e ao `next start`, para
  a rota de relatório encontrar o `report.md`.
- Rate limit do edge: o browser headless é classificado como `bot` (30 req/min);
  no QA visual usei um UA Chrome não-headless e reiniciei o servidor entre lotes
  (o balde é em memória). O e2e HTTP envia UA de browser + `Accept-Language` +
  `Sec-CH-UA` e faz ~20 pedidos, dentro dos 120/min humanos.

---

## 2. Matriz de rotas

Obtido com o servidor de produção em `127.0.0.1:3210`. “Consola” = `console` +
`errors` do Chrome (page errors). 1440=1440×900, 390=390×844.

| Rota | Esperado | Obtido | 1440 | 390 | Consola | Veredicto |
|---|---|---|---|---|---|---|
| `/` | 200 | 200 | ok | ok | 0 | PASSA |
| `/precos` | 200 | 200 | ok | ok | 0 | PASSA |
| `/docs` | 200 | 200 | ok | ok | 0 | PASSA |
| `/login` | 200 | 200 | ok | ok | 0 | PASSA |
| `/registro` | 200 | 200 | ok | ok | 0 | PASSA |
| `/robots.txt` | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/sitemap.xml` | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/nao-existe` | 404 | 404 | ok | ok | 0 | PASSA (copy em inglês, §6) |
| `/dashboard` sem sessão | 307 → `/login` | 307, `Location: /login` | ok | ok | 0 | PASSA |
| `/assets` sem sessão | 307 → `/login` | 307 | ok | ok | 0 | PASSA |
| `/runs` sem sessão | 307 → `/login` | 307 | ok | ok | 0 | PASSA |
| `/findings` sem sessão | 307 → `/login` | 307 | ok | ok | 0 | PASSA |
| `/dashboard` com sessão | 200 | 200 | ok | ok | 0 | PASSA |
| `/assets` com sessão | 200 | 200 | ok | ok | 0 | PASSA |
| `/runs` com sessão | 200 | 200 | ok | ok | 0 | PASSA |
| `/runs/5107a2f3-…` | 200 | 200 | ok | ok | 0 | PASSA |
| `/findings` com sessão | 200 | 200 | ok | ok | 0 | PASSA |
| `/findings/ebe871b7-…` | 200 | 200 | ok | ok | 0 | PASSA |
| `/api/healthz` | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/ready` | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/assets` sem sessão | 401 | 401 `unauthorized` | n/a | n/a | n/a | PASSA |
| `/api/runs` sem sessão | 401 | 401 | n/a | n/a | n/a | PASSA |
| `/api/findings` sem sessão | 401 | 401 | n/a | n/a | n/a | PASSA |
| `/api/assets` com sessão | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/runs` com sessão | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/findings` com sessão | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/findings/:id` com sessão | 200 | 200 | n/a | n/a | n/a | PASSA |
| `/api/runs/:id/report` com sessão | 200 `text/markdown` | 200, 6 724 B, `.md` | n/a | n/a | n/a | PASSA |
| Run/achado de outra org (demo) | 404 | 404 | n/a | n/a | n/a | PASSA |

Medições de layout (`scrollWidth` vs `innerWidth`): todos os 11 ecrãs deram
`1440/1440` e `390/390`. `run` e `finding` só crescem em altura (1440: 1 521 e
919 px; 390: 2 225 e 1 465 px). Em 390 a tabela de runs tem scroll horizontal
**dentro** do container (`overflow-x-auto`, 356 px visíveis de 920 px), não na
página. Screenshots em `/tmp/opencode/w09-qa/{1440,390}-*.png`.

---

## 3. Fluxo real (prova)

Execução do CI (`5-e2e.log`):

1. `POST /api/auth/register` → **201**, org `W09 E2E mx118pcw`.
2. `POST /api/auth/logout` → sessão revogada; `POST /api/auth/login` → **200**,
   cookie `__Host-sess`; `GET /api/auth/session` devolve o mesmo email.
3. `POST /api/assets` → **201** `w09-mx118q7j.invalid`
   (`aecd438b-49e7-46c5-9a88-3fb0d28df9eb`).
4. `POST /api/assets/:id/verify` → **200** `{state:"pending"}`. Sem DNS/TXT
   publicado não há posse; é o resultado correto, não um erro.
5. `POST /api/runs` → **201** `2acb647f-7578-403f-abf8-0ce6c8d89c05`.
6. `node worker/index.mjs --once` (`PROFANUS_ENGINE_REMOTE=offline`) → run
   `done`, 6/6 fases, 175 testados / 23 saltados.
7. `GET /api/findings?runId=…` → **4** achados; listagem da org → **4**.
8. `GET /api/runs/:id/report` → **200**, `Content-Type: text/markdown`,
   `Content-Disposition` com `.md`, **6 724 bytes**; ficheiro em
   `/tmp/opencode/w09-ci-20261128-201838/w09-report-2acb647f-….md`.

Sessão visual usada para os screenshots: run
`5107a2f3-920b-4552-8202-fb64c9beaab9`, alvo `w09-mx10x5r2.invalid`, 4 achados
(2 ALTA, 2 MÉDIA), finding `ebe871b7-3574-4f49-b314-86de11f8ed3d`. O botão
“Descarregar .md” do finding foi acionado por teclado e gravou 598 bytes com
`# [HIGH] ebe871b7-… — nginx resolver off-by-one (DNS response)`.

Multi-tenant (curl com sessão `demo@profanus.test`): `/api/assets` e
`/api/findings` devolvem listas vazias; run, finding e relatório do e2e devolvem
**404**. Isto prova o isolamento ao nível da rota. O RLS ao nível da BD **não**
foi provado nesta máquina: o role `rls` é superuser/BYPASSRLS (§5) — estado de
28/11; **atualizado 29/11/2026**: o role `rls` passou a LOGIN NOBYPASSRLS, senha
`profanus` (§1), pelo que a prova de RLS em dev voltou a ser possível (reexecução
pendente da subida da BD).

---

## 4. Responsivo, reduced-motion e teclado

### 4.1 Reduced motion

`Emulation.setEmulatedMedia` com `prefers-reduced-motion: reduce`, 1440×900.
Em `/`, `/dashboard`, `/assets` e `/findings/:id`:

- `matchMedia("(prefers-reduced-motion: reduce)").matches` → `true`;
- `document.getAnimations().length` → **0**;
- `--motion-dur-3` → **0s**;
- duas screenshots com 1,2 s de intervalo → SHA-256 **idêntico** (sem movimento).

O canvas ASCII estava presente em `/`; em reduced-motion fica estático (0
animações registadas; a taxa de redesenho do canvas não foi instrumentada). O
componente tem guarda `matchMedia` própria em `components/ascii-field.tsx`.

### 4.2 Teclado

| Ecrã | Sequência observada | Resultado |
|---|---|---|
| `/` | `PROFANUS` → `Console` → `Alvos` → `Pedir varredura` → `canvas` → CTA | Foco visível 2 px (ember ou text-dim); canvas aceita setas sem perder foco nem fazer scroll. Sem skip link na landing. |
| `/login` | `Pular para o conteúdo` → `PROFANUS` → email → password → `Entrar` | 2 px de outline em todos; `Enter` no password submeteu e chegou a `/dashboard`. |
| `/dashboard` | 1.º Tab = skip link; `Enter` → `#conteudo` (scrollY 56); Tab seguinte = `Ver runs →` | Skip link funciona e salta a nav. O foco fica em `BODY` (main sem `tabindex="-1"`). |
| `/findings/:id` | 12.º Tab = `Descarregar .md` | `Enter`/download por teclado gerou o `.md`; ciclo continua sem armadilha. |
| `/runs/:id` | nav → breadcrumbs → achados | Todos os links/botões com outline; sem armadilha. |

Ressalvas de teclado: o canvas é focável mas tem `aria-hidden="true"` e não tem
nome acessível (§6); a landing não tem skip link; o foco pós-skip cai no `body`.

---

## 5. Revisão dos testes existentes

| Ficheiro | Observação | Ação |
|---|---|---|
| `tests/auth.test.ts:215` | Registo duplicado usa o limite persistente `register:ip` (10/h). Ao 3.º run do CI deu `429 !== 201`; também deixou 5 orgs “Duplicate Test Org” na BD. | CI limpa `register:%`/`login:%` antes da etapa 2. Teste não foi reescrito. |
| `tests/rls.test.ts` | Assumia orgs `1111…`/`2222…` e fixtures pré-semeados; na BD atual não existem. Além disso, o role `rls` é **superuser com BYPASSRLS**: o Postgres ignora FORCE RLS e qualquer “verde” seria falso. | O teste deteta o role e faz skip com a razão impressa (8 skips). Prova de RLS real continua a ser a de `security/R04-rls.md` com `pf_app NOSUPERUSER NOBYPASSRLS`. **Atualizado 29/11/2026:** o role `rls` é agora LOGIN NOBYPASSRLS (senha `profanus`) — a razão de skip por BYPASSRLS deixou de existir; a ausência de fixtures (orgs `1111…`/`2222…`) continua; reexecutar `tests/rls.test.ts` quando a BD de dev subir. |
| `tests/routes-hardening.test.ts:33` | O teste de CSP espera ausência de `unsafe-eval`, mas em `NODE_ENV=development` o middleware injeta-o para o React Refresh. | CI corre testes com `NODE_ENV=test`; em produção a CSP é estrita. Não é bug do middleware. |
| `tests/e2e.flow.test.ts` (novo) | Sem `BASE_URL` faz skip impresso na 1.ª fase; corre de verdade no smoke. | É o único skip esperado além dos 8 de RLS. |
| Restantes 11 ficheiros | Sem `assert.ok(true)`, sem sleeps cegos; integração HMAC/ratelimit/callback corre contra Postgres. | Sem alterações. |

Resumo dos 9 skips: 1 e2e (`BASE_URL` ausente na fase 1) + 8 RLS
(`role rls é superuser/BYPASSRLS`). Todos imprimem a razão no reporter.
[Estado de 28/11 — **atualizado 29/11/2026**: `rls` agora LOGIN NOBYPASSRLS,
senha `profanus` (§1); recontar os skips na próxima execução.]

---

## 6. Falhas e lacunas encontradas (com dono)

Nenhuma bloqueia o CI. Não foram corrigidas por W09 (fora de posse).

| # | Ficheiro:linha | Problema | Dono | Sev. |
|---|---|---|---|---|
| 1 | `app/(app)/dashboard/page.tsx:281` e `:288` | Texto `#060607` sobre `bg-ember` `#e0241f` = **4,28:1** (AA pede 4,5:1) no chip “PRÓXIMO PASSO” e no botão “Verificar em Alvos”. axe: `color-contrast` (2 nós). | W02 | média |
| 2 | `components/landing/finding-artifact.tsx:116` | `<pre>` com `overflow-x-auto` e sem `tabindex`; conteúdo largo não é alcançável por teclado. axe: `scrollable-region-focusable` (2 nós). | landing | média |
| 3 | `components/ascii-field.tsx:663` + `components/landing/hero.tsx:51` | Canvas `tabIndex={0}` dentro de `aria-hidden="true"`, sem `role`/`aria-label`. axe: `aria-hidden-focus` (incompleto) e controlo sem nome. | ascii/landing | média |
| 4 | `app/(app)/findings/[id]/page.tsx:299` + `worker/index.mjs:554-560` | Finding mostra “0 ficheiros” embora `evidence` tenha 66 linhas: o worker insere `evidence` sem `finding_id`, logo nada liga ao achado. O caminho de origem aparece, mas a lista fica vazia. | W04 (worker) / W03 (query) | média |
| 5 | `app/layout.tsx:27` + `app/(app)/dashboard/page.tsx:14`, `app/(app)/assets/page.tsx:8` | Título duplicado: `Dashboard — Profanus · Profanus`, `Alvos — Profanus · Profanus`. O template já acrescenta `· Profanus`. | W02 | baixa |
| 6 | `app/not-found.tsx` (ausente) | 404 global é o default do Next em inglês (“This page could not be found.”); só o segmento `(app)` tem `not-found.tsx`. | W10/landing | baixa |
| 7 | `app/(app)/runs/[id]/page.tsx` (secção de evidência) | O run lista `report.md` mas não oferece link de download; a API `/api/runs/:id/report` funciona. O `.md` do finding tem botão. | W03 | baixa |
| 8 | `app/layout.tsx` | Landing pública não tem skip link (o console tem em `app/(app)/layout.tsx:23`). | landing | baixa |
| 9 | `components/landing/ticker.tsx:18` | `aria-label` num `div` sem `role` (axe `aria-prohibited-attr`, incompleto). | landing | baixa |
| 10 | `app/(app)/layout.tsx:59` | `#conteudo` não tem `tabindex="-1"`: após o skip link o foco fica em `BODY`; próximo Tab salta a nav, mas o foco não é anunciado. | W01 | baixa |
| 11 | `app/robots.ts`/`sitemap.ts` (config) | Em dev o `Host`/`Sitemap` saem como `http://localhost:3000` porque `PROFANUS_BASE_URL` do `.env` é 3000. Esperado em dev; produção tem de definir a URL real. | W08/ops | info |

Sem bugs de produto que façam o CI falhar. As duas falhas observadas durante o
trabalho foram de teste/ambiente (registo 429 e CSP em dev), tratadas acima.

---

## 7. Pendências

1. W02: corrigir o contraste dos dois elementos do dashboard (#1) e o título
   duplicado (#5).
2. landing/ascii: foco e nome do canvas (#3), skip link (#8), `<pre>` focável
   (#2), `aria-label` do ticker (#9).
3. W04/W03: ligar `evidence.finding_id` no callback/worker para a página do
   achado deixar de mostrar 0 ficheiros (#4).
4. W03: link de download do relatório no detalhe do run (#7).
5. W10/landing: `app/not-found.tsx` em pt-BR (#6).
6. Ops: provar RLS com `pf_app NOSUPERUSER NOBYPASSRLS`; o role de dev `rls` é
   superuser e invalida os testes de RLS (skip impresso).
   **Atualizado 29/11/2026:** `rls` é LOGIN NOBYPASSRLS (senha `profanus`); a
   conexão admin é `PROFANUS_ADMIN_DATABASE_URL`, fallback
   `postgres://profanus:profanus@127.0.0.1:5433/profanus` (superuser `profanus`,
   BD `profanus` — confirmado pelo dono; é o que `app/scripts/e2e.sh:22` usa para
   aplicar `app/db/grants.sql`). Reexecução dos testes de RLS pendente da subida
   da BD.

---

## 8. Gate de a11y (Orbita, 29/11/2026)

`tests/a11y-gates.test.ts` (axe-core 4.14.1 via @axe-core/playwright) + LHCI
(`lighthouserc.json`), acoplados como etapa 6 do `scripts/ci.sh`.

- **Achado W02 (contraste ember no dashboard) está MORTO — verificado com
  scan autenticado em 29/11/2026**: `/dashboard`, `/assets`, `/runs` e
  `/findings` saíram com ZERO violações de `color-contrast` (a correção do W02
  chegou; o console inteiro limpo no bloco 1.4.3).
- Passe de 29/11/2026 (com a BD de dev no ar, build prod `.next-prod`,
  porta 3200): **9/9 verde** — 5 rotas públicas + 4 do console com 0 violações
  serious/critical, após 2 correções mínimas: (1) `landing.css` — o estado
  inativo do how-it-works saiu de `opacity: 0.28` (2.22:1) para os tokens
  `alabaster-300` (7.95:1) / `alabaster-400` (6.28:1); (2) nomes acessíveis
  passaram a incluir o texto visível (P-chip via `after:content-['P']` no
  nav-dock/brand-lockup/console-nav; "profanus@dev — início" no site-shell;
  "Sair — terminar sessão" no logout-button) — o axe compara o texto visível
  com o nome e um glifo de texto decorativo (o "P" do chip) fora do nome
  derruba a regra, mesmo com `aria-hidden` (comprovado por réplica).
- Exclusão documentada no gate: `.clients-viewport` (marquee em animação
  contínua torna a extração de texto do axe dependente da fase — flake;
  labels dos tiles textualmente corretos). Decisão de produto pendente com a
  lane da landing.
