# Tarefa J — Backend 2: endurecimento da API, rate limit, auditoria e posse de ativo

Repo: `/home/teteu/profanus/PTAAS/app`. Stack: `../STACK.md`. A tarefa I faz `db/schema.ts`, `lib/auth.ts` e as rotas de auth;
**assume que existem** (`getSession`, `requireOrg`, `withTenant`) e não as reescrevas.

**Possuis:** `middleware.ts`, `lib/csp.ts`, `lib/ratelimit.ts`, `lib/csrf.ts`, `lib/audit.ts`, `lib/hmac.ts`, `lib/validate.ts`,
`app/api/assets/route.ts`, `app/api/assets/[id]/verify/route.ts`, `app/api/internal/run-callback/route.ts`,
`tests/ratelimit.test.ts`, `tests/hmac.test.ts`, `tests/csrf.test.ts`.

## 1. `middleware.ts` + `lib/csp.ts`
Nonce por pedido (`crypto.randomUUID()` → base64), `Content-Security-Policy`: `default-src 'self'`, `script-src 'self' 'nonce-…' 'strict-dynamic'`,
`style-src 'self' 'unsafe-inline'` (Tailwind), `img-src 'self' data:`, `connect-src 'self'`, `frame-ancestors 'none'`,
`object-src 'none'`, `base-uri 'none'`, `form-action 'self'`. O nonce vai em `x-nonce` e no header; o `layout.tsx` da tarefa G/H lê-o.
Nada de `unsafe-eval`.

## 2. `lib/ratelimit.ts`
Janela deslizante em Postgres (`rate_limits(key text, ts timestamptz)` + índice), função `limit(key, max, windowSec)` → `{ok, remaining, resetAt}`
com um único `INSERT ... RETURNING` + `COUNT`. Chave por `ip` **e** por `user`. `429` com `Retry-After` correto.
Se `DATABASE_URL` faltar, cai num Map em memória (para testes).

## 3. `lib/csrf.ts` e `lib/validate.ts`
`assertSameOrigin(req)` (Origin ou `Sec-Fetch-Site`) para escritas; `doubleSubmit(req, cookie)` para as rotas sem Origin.
`validate.ts`: helpers zod `parseBody`, `parseQuery`, `parseParams` que devolvem `400` com `{field, message}` e **não** ecoam o valor.

## 4. `lib/audit.ts`
`append({orgId, actorId, action, payload})` calcula `hash = sha256(prev_hash || canonical_json)` e grava numa transação com
`SELECT ... FOR UPDATE` da última linha da org (cadeia íntegra); `verifyChain(orgId)` devolve `{ok, brokenAt}`.

## 5. `lib/hmac.ts`
`sign(body, ts)` / `verify(body, ts, sig)` com HMAC-SHA256, `crypto.timingSafeEqual`, janela ±300 s e rejeição de `ts` repetido
(usa a tabela `rate_limits` como nonce store). O motor (Python) manda `x-prof-ts` e `x-prof-sig`.

## 6. Rotas
`POST /api/assets` (zod: kind em {domain,ip}, value validado por tipo; gera `verify_token` de 32 bytes; rate limit 20/h por conta; audit);
`GET /api/assets` (lista da org via `withTenant`); `POST /api/assets/[id]/verify` (lê o token e confirma posse — se a leitura de rede
falhar, devolve `{state:"pending"}` sem rebentar); `POST /api/internal/run-callback` (HMAC obrigatório, atualiza run/findings, idempotente
por `run_id`+`stage`).

## Aceite
`npx tsc --noEmit` limpo; os 3 testes cobrem janela deslizante, HMAC (válido, expirado, assinatura errada) e CSRF (origem cruzada → 403).
Imprime ≤ 12 linhas no fim com o que ficou por fazer.
