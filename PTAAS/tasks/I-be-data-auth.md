# Tarefa I — Backend 1: schema Postgres, RLS e autenticação

Repo: `/home/teteu/profanus/PTAAS/app`. Stack e contrato de dados: `../STACK.md`.
Trabalha com Node 26, Drizzle + `pg`, Postgres 16 (pode **não** estar a correr: o typecheck não depende disso).

**Possuis:** `db/schema.ts`, `db/client.ts`, `db/policies.sql`, `db/migrations/0001_init.sql`, `drizzle.config.ts`,
`lib/auth.ts`, `app/api/auth/register/route.ts`, `app/api/auth/login/route.ts`, `app/api/auth/logout/route.ts`,
`app/api/auth/session/route.ts`, `tests/auth.test.ts`. Não toques em `lib/*` de outra pessoa (csp/ratelimit/csrf/audit/hmac).

## 1. `db/schema.ts` (Drizzle, Postgres)
`orgs(id uuid pk, name, slug unique, created_at)`; `users(id, org_id fk, email citext unique, password_hash, role, created_at)`;
`sessions(id, user_id, token_hash bytea, created_at, last_seen, expires_at, absolute_expires_at, revoked_at, ip, ua)`;
`assets(id, org_id, kind, value, verify_token, verified_at, created_at)`; `plans(code pk, name, price_cents, runs_per_month)`;
`subscriptions(id, org_id, plan_code, status, period_start, period_end)`; `runs(id, org_id, asset_id, state, started_at, finished_at,
counters jsonb)`; `findings(id, run_id, org_id, severity, cwe text[], cve text[], endpoint, confidence, title, evidence_path)`;
`coverage(id, run_id, stage, tested, skipped, note)`; `audit_log(id bigserial, org_id, actor_id, action, payload jsonb, prev_hash bytea,
hash bytea, created_at)`. Índices: `findings(run_id, severity)`, `assets(org_id)`, `sessions(user_id)`.

## 2. RLS (é o coração do isolamento)
`db/policies.sql`: `ENABLE ROW LEVEL SECURITY` + `FORCE` em todas as tabelas com `org_id`, policy por
 `org_id = current_setting('app.org_id')::uuid` (USING e WITH CHECK). `db/client.ts` expõe `withTenant(orgId, fn)` que abre
uma transação, faz `SET LOCAL app.org_id`, corre `fn` e fecha. Nenhuma query de tenant sem passar por lá.

## 3. `lib/auth.ts`
Argon2id (`@node-rs/argon2`, `m=19456,t=2,p=1`), hash de sessão com `crypto.createHash('sha256')` do token (32 bytes random),
 cookie `__Host-sess` (httpOnly, secure, sameSite lax, path=/, sem domain), expiração absoluta 30 d e ociosa 7 d, rotação do
 token a cada login, `getSession()` (server) que valida por hash e expiração, `requireOrg()` que devolve `{userId, orgId}` ou 401.

## 4. Rotas
`register` (zod: email, password ≥ 12 com regex de complexidade mínima, org name) cria org+user+session em transação;
`login` (rate limit entra na tarefa J — só deixa um TODO claro), `logout` revoga, `session` devolve o utilizador e a org.
Todas devolvem JSON tipado e **nunca** incluem `password_hash`.

## Aceite
`npx tsc --noEmit` limpo; `tests/auth.test.ts` (node:test) cobre: hash/verify Argon2id, e-mail duplicado → 409, sessão expirada
→ null, `__Host-sess` atributos corretos. Se `DATABASE_URL` não existir, os testes de BD fazem `skip`. Imprime ≤ 12 linhas no fim.
