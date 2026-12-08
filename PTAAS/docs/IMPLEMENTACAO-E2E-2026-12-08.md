# Implementação das Correções E2E — Profanus PTaaS (2026-12-08)

- **Branch:** `integ/pilot-2026-12-03`
- **Base:** `5faf2ae` (após `65ca6df` portal `/p/<token>`, `00475d5` CSRF endurecido e `5faf2ae` revogação/redeclaração de autorização)
- **Validação final:** `npx tsc --noEmit` limpo; `npm test` em `PTAAS/app` com **270 pass / 0 fail / 5 skipped** (`a11y-gates` e `e2e.flow` sem `BASE_URL`).
- **Nota sobre o worker (P0.1):** A suíte `PTAAS/worker` (`node --test`) continua não determinística por colisão de estado compartilhado em `hmac_nonces` (já registrado como P0.1 em `PLANO-CORRECOES-2026-12-04.md`); não foi mascarada com `--test-concurrency=1`.

---

## 1. Mapa de implementação (achado → commit → teste → verificação manual)

| Achado | Tarefa | Commit(s) | Teste automatizado | Como verificar à mão |
|---|---|---|---|---|
| E2E-02 (blocker) | **T1** — Disparo direto em `POST /api/runs` + `PainelRunStart` em `/assets/:id` | `fb07bd2`, `2a3754c` | `tests/run-requests.test.ts` (`post_api_runs_auto_creates_run_and_reserves_credits`, `post_api_runs_returns_202_in_operator_mode`), `tests/ownership.test.ts`, `tests/consent.test.ts` | 1. Com ativo verificado, autorização vigente e ≥ 15 créditos, abrir `/assets/<id>`, escolher `Standard` e clicar **Iniciar varredura** → redireciona para `/runs/<runId>` (`201 { runId, state: "queued" }`).<br>2. Repetir sem créditos → exibe erro `insufficient_credits` + link **Comprar créditos** (`/creditos`), sem criar run.<br>3. Com `PROFANUS_RUN_APPROVAL=operator`, `POST /api/runs` devolve `202 { requestId, state: "requested" }`. |
| E2E-01 / elo de entrega | **T2** — Entrega automática do laudo no `run-callback` (`done`) | `5e9d02a` | `tests/run-callback.test.ts` (`final_done_auto_delivers_report_and_portal_link_idempotently`), `tests/operator-deliver.test.ts` | 1. Enviar callback final assinado por HMAC fechando um run em `done` → resposta `200` traz `portalUrl` (`/p/v1...`) e `delivery`; tabela `reports=1`, `deliveries=1`.<br>2. Abrir `portalUrl` sem sessão → exibe/baixa o laudo.<br>3. Reenviar o mesmo callback → `idempotent: true`, contagens permanecem `1` e nenhum segundo e-mail é disparado.<br>4. Sem `RESEND_API_KEY` → callback continua `200`, grava `delivery.state = 'failed'` e devolve o link. |
| E2E-06 (alto) | **T3** — Posse vencida (`verificationExpiresAt <= now`) em `/assets/:id` | `42ab828` | `tests/asset-ownership-ui.test.ts` (`ownershipStatusOf`) | 1. No Postgres local, ajustar `verification_expires_at = now() - interval '1 day'` num ativo já verificado (`verified_at` preenchido).<br>2. Abrir `/assets/<id>` → exibe selo **Prova de posse vencida**, alerta e botão **Verificar de novo**. |
| E2E-08 (médio) | **T4** — Descarregar laudo + link partilhável do portal em `/runs/:id` | `fb1f055` | `tests/run-report-links.test.ts` | 1. Abrir `/runs/<id>` de um run `done` com entrega → aparecem os botões **Descarregar laudo** (`/api/runs/<id>/report`) e **Link partilhável do portal** (`/p/<token>?run=<id>`).<br>2. Abrir `/runs/<id>` de um run `pending`/`running` → nenhum dos dois botões aparece. |
| E2E-16 (alto) | **T5** — Pré-validação de posse, autorização e créditos em `POST /api/run-requests` | `254f7c0` | `tests/run-requests.test.ts` (`post_run_requests_prevalidates_ownership_authorization_and_credits`) | 1. Enviar `POST /api/run-requests` para ativo sem posse → `409 { code: "ownership_unproven", ... }` e `SELECT count(*) FROM run_requests WHERE asset_id = ...` retorna `0`.<br>2. Repetir com autorização expirada (`409 authorization_expired`) ou saldo insuficiente (`409 insufficient_credits`) → nenhuma linha gravada. |
| E2E-17 (médio) | **T6** — Consentimento de autorização sem IP (`acceptedIp: null` + `acceptedIpSource`) | `f1cc120` | `tests/authorization-ip.test.ts` | 1. Aplicar `db/migrations/0020_authorization_ip_source.sql` (idempotente via `psql`).<br>2. Chamar `POST /api/assets/<id>/authorization` sem `X-Real-IP`, sem `X-Forwarded-For` e sem socket IP → `201` com `acceptedIp: null` e `acceptedIpSource: "missing"` (sem erro `22P02` de coluna `inet`). |
| E2E-18 (médio) | **T7** — Consolidação de `/assets/creditos` em `/creditos` | `7eb138d` | `npx next typegen && npx tsc --noEmit` | 1. Clicar em **Créditos** na tela `/assets` → abre `/creditos`.<br>2. Acessar `/assets/creditos` diretamente → redirect permanente (`308`) para `/creditos`, sem 404. |
| E2E-19 (baixo) | **T8** — Logout com `Cache-Control: no-store` e expiração de `__Host-sess` e `__Host-csrf` | `23a6824` | `tests/sessions.test.ts` (`POST /api/auth/logout devolve no-store e expira sessao e csrf com Max-Age=0`) | 1. Executar `POST /api/auth/logout` autenticado.<br>2. Conferir header `Cache-Control: no-store` e dois `Set-Cookie` com `Max-Age=0` limpando `__Host-sess` e `__Host-csrf`. |

---

## 2. Decisões de desenho

1. **`PROFANUS_RUN_APPROVAL` com default `auto` (T1):**
   - Por padrão (`auto`), `POST /api/runs` executa o caminho único self-serve: valida termos, posse, autorização vigente, limites da org e créditos na **mesma transação** (`withTenant` + `withIdempotency`), inserindo o run diretamente para o worker consumir e reservando os créditos atomicamente.
   - O modo operado foi mantido integralmente atrás de `PROFANUS_RUN_APPROVAL=operator` (`202 { requestId, state: "requested" }` com header `Deprecation: true`), permitindo ligar aprovação manual por ambiente sem alterar código.
   - **Mapeamento de estado (`pending` → `queued`):** A constraint `runs_state_check` no Postgres e o claim do worker (`worker/index.mjs:408`) usam `state = 'pending'`. Para preservar compatibilidade imediata com o worker e sem migração destrutiva de enum/constraint, `runs.state` continua gravado como `'pending'` no banco enquanto a resposta HTTP de `POST /api/runs` devolve `201 { runId, state: "queued", scopeSha256 }`.

2. **Entrega automática fora da transação do callback (T2):**
   - Em `/api/internal/run-callback`, a entrega automática (`deliverCompletedRun` em `lib/operator/deliver.ts`) roda imediatamente **após** o commit da transação que marca o run como `done` e liquida créditos.
   - Isso evita segurar locks de banco durante a chamada HTTP do Resend e garante que qualquer falha de e-mail ou ausência de `RESEND_API_KEY` grave `deliveries.state = 'failed'`, devolva `portalUrl` e **nunca** quebre o callback `200` do worker.
   - A idempotência atua em duas camadas: nonce do callback (`hmac_nonces`) e consulta prévia em `deliveries` por `(org_id, run_id)` via `withTenant`.

3. **Pré-validação em `POST /api/run-requests` vs modo operador legado nos testes (T5):**
   - `createRunRequest` recebeu a flag `prevalidate` (ativa em `POST /api/run-requests`), validando `assertRunAuthorized` e saldo em `credit_wallets >= costOf('run.' + profile)` antes do `INSERT`. Assim nenhum pedido inválido polui a fila, mantendo `ownership.test.ts` e `consent.test.ts` (que exercitam a recusa na borda do operador) operacionais.

4. **Migração `0020_authorization_ip_source.sql` idempotente (T6):**
   - Escrita com `ADD COLUMN IF NOT EXISTS` e `DO $$ ... IF NOT EXISTS (SELECT 1 FROM pg_constraint ...) $$` para poder ser aplicada diretamente via `psql` em produção (onde `schema_migrations` usa `version`) bem como pelo runner do repo (`filename`/`sha256`).
