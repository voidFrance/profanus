# R04 — isolamento multi-tenant (RLS), provado contra Postgres 16 real

28/11/2026. Postgres 16.16 em docker (`pf-rls`, porta 5433), schema aplicado de
`db/migrations/0001_init.sql`, role de aplicação **`pf_app` LOGIN NOBYPASSRLS NOSUPERUSER**.
Tabelas criadas por um owner diferente da role de aplicação, com `FORCE ROW LEVEL SECURITY`.

## O que estava errado

1. **`coverage` não tinha política nenhuma** — e não tem `org_id`. Qualquer leitura
   (`SELECT * FROM coverage WHERE run_id = ...`, que o app faz para o relatório) via **todas**
   as orgs. **Vazamento cross-tenant real**, silencioso.
2. **`current_setting('app.org_id')` sem `missing_ok`** — fora de uma transação com
   `set_config`, a query não devolve zero linhas: **rebenta com ERROR**. Dois efeitos: rotas
   que não passam por `withTenant` dão 500 (a falha parece bug, não isolamento) e o erro pode
   ser usado como oráculo de existência.
3. **`sessions`, `orgs`, `plans`, `rate_limits` sem política** — correto por desenho para
   `orgs`/`plans`/`rate_limits`; para `sessions` é uma decisão a declarar (é procurada por
   `token_hash` antes de existir org), não um esquecimento — ficou escrito no ficheiro.
4. `withTenant` estava **certo**: `set_config('app.org_id', $1, true)` é local à transação
   (o buraco clássico é `SET`/`is_local=false`, que fica colado à ligação do pool). Provado
   abaixo com 20 transações intercaladas.

## O que mudei (`db/policies.sql`)

- função `app_org_id()`: `NULLIF(current_setting('app.org_id', true), '')::uuid` — sem org
  posta devolve NULL, e `org_id = NULL` não é verdadeiro → **zero linhas, sem erro**.
- as 6 tabelas com `org_id` ficam num único `DO` com `ENABLE` + `FORCE` + `USING`/`WITH CHECK`.
- `coverage` passa a ter política por `EXISTS (SELECT 1 FROM runs r WHERE r.id = coverage.run_id
  AND r.org_id = app_org_id())` — e o RLS de `runs` ainda se aplica por dentro.

`db/client.ts`: só a importação (`./schema.ts`), para o teste correr no Node sem bundler.

## Prova (`tests/rls.test.ts`, 7/7 verdes)

`DATABASE_URL=postgres://pf_app:app@127.0.0.1:5433/profanus node --test tests/rls.test.ts`

| # | Caso | Resultado |
|---|---|---|
| 1 | SELECT como org A | `a.example` (só A) |
| 1b | SELECT como org B | `b.example` |
| 2 | INSERT com `org_id` de B, sessão em A | `ERROR: new row violates row-level security policy` |
| 3 | UPDATE/DELETE de linha de B, sessão em A | `rowCount = 0`, B intacto (`b.example`) |
| 4 | Query sem org posta | `0` linhas, sem erro (depois do fix) |
| 5 | `set_config(...,true)` + COMMIT | 0 linhas (o valor morre com a transação) |
| 6 | JOIN `findings × runs` | só `A-finding` |
| 7 | `coverage` (sem org_id) | só `1` (da org A) — antes via as duas |
| 8 | 20 transações intercaladas, 2 orgs, `pg_sleep(20ms)` | 20/20 viram a org certa |
| 9 | `set_config(...,false)` (session) | cola à ligação: troca de org no mesmo cliente muda o que vê |

## Limites honestos

- O RLS defende de **bug de aplicação**, não de role comprometida: `pf_app` pode pôr
  `app.org_id` em qualquer org. O que o protege é o app só o pôr a partir da sessão.
- **Falta**: teste de integração que falhe quando uma `route.ts` nova não chama `requireOrg`
  (hoje a auth é por rota, não no middleware); e `sessions` devia guardar `org_id` para o
  logout/listagem poderem ser filtrados pelo banco.
- Reproduzir: `docker run -d --rm --name pf-rls -e POSTGRES_PASSWORD=rls -e POSTGRES_USER=rls
  -e POSTGRES_DB=profanus -p 5433:5432 postgres:16`, aplicar `0001_init.sql`, criar `pf_app`,
  aplicar `db/policies.sql`, semear como em `tests/rls.test.ts`.
