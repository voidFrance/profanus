# E2E do Profanus — 28/11/2026, 13:35Z

`bash app/scripts/e2e.sh` → **28 PASS, 0 FAIL**. Build de produção (`PROFANUS_DISTDIR=.next-prod`,
`next start -H 127.0.0.1 -p 3200`), Postgres real com a role de aplicação `pf_app` (NOBYPASSRLS).

## O percurso, e o que cada passo provou

| passo | resultado |
|---|---|
| servidor de produção a responder | 200 |
| registo (e-mail novo, org criada) | 201 |
| login + sessão | 200 / 200 |
| sem cookie / cookie forjado | 401 / 401 |
| criar ativo (domínio) + token de posse | 201, token de 64 hex |
| verificar posse (sem registo DNS → pendente) | 200 |
| CSRF com `Origin` cruzada | 403 |
| criar run pela API | 201 |
| **motor a sério** (e0,e1,e3,e4,e5 em aqueceai.pro) | 6 achados, 1m50s |
| callback assinado com HMAC | 200 |
| callback repetido com assinatura nova | 200 (idempotente) |
| replay do mesmo `ts` | 401 |
| callback sem assinatura / `ts` expirado | 401 / 401 |
| achados na BD / um só run | 6 / 1 |
| cadeia de auditoria (`verifyChain`) | `{ok:true, brokenAt:null}` |
| dashboard / assets | 200 / 200 |
| CSP presente, sem header `Server`, sem stack trace | 1 / 0 / 0 |
| corpo de 6 MB | 413 |
| `Host: evil.com` | 421 |
| ativo com `<img src=x onerror=...>` | 400 |
| 30 logins de bot em rajada | 429 dispara |

## Três bugs que o E2E encontrou (e que os testes unitários não apanhavam)

1. **Login impossível sob RLS.** `users` estava com `ENABLE`+`FORCE RLS`, e a autenticação procura o
   utilizador por e-mail **antes** de existir `app.org_id` → zero linhas → "credenciais inválidas"
   sempre. Só aparecia com a role `pf_app`; com a `rls` (superuser) tudo passava. Corrigido em
   `db/policies.sql` com a política `users_auth_lookup` (`FOR SELECT USING (app_org_id() IS NULL)`),
   que é permissiva apenas fora de `withTenant`. É o tipo de falha que só um E2E com a role certa mostra.
2. **Faltava a rota que cria um run.** O `run-callback` exige um `runId` existente, e nada no produto
   o criava. Criada `app/api/runs/route.ts` (`POST` com CSRF + quota 6/h por utilizador + auditoria;
   `GET` com a lista da org).
3. **Idempotência vs anti-replay.** Repetir o callback com o mesmo `ts`/`sig` devolve 401 (correto —
   é replay). A idempotência prova-se com assinatura **nova** e o mesmo `runId`: 200, e o número de
   achados não duplica (6 antes e depois).

## O que continua mock

Os ecrãs do dashboard leem `app/(app)/mock.ts` — a integração UI↔API é o passo seguinte. O E2E prova
que a **API e o motor** estão inteiros; a UI já consome os mesmos números, mas ainda não do banco.
