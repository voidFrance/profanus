# R12 — CWE/OWASP: a matriz real do código (28/11/2026)

Fontes citadas: **OWASP Top 10:2025** (`https://top10.owasp.org/2025/en/`, release 2025) e
**2025 CWE Top 25** (`https://cwe.mitre.org/top25/archive/2025/2025_cwe_top25.html`, última
actualização 15/12/2025). Tudo abaixo foi verificado no código de `/home/teteu/profanus/PTAAS/app`
(4 518 linhas de TS/TSX), não de memória.

## OWASP Top 10:2025 — estado

| # | categoria | controlo nosso (ficheiro) | prova | estado |
|---|---|---|---|---|
| A01 | Broken Access Control | `requireOrg()` + `withTenant()` + RLS em todas as tabelas de tenant (`lib/auth.ts`, `db/client.ts`, `db/policies.sql`) | `tests/rls.test.ts` (7 casos, Postgres real), `and(eq(assets.id,…), eq(assets.orgId, orgId))` em `verify/route.ts:372,403,426` | **coberto** |
| A02 | Security Misconfiguration | CSP por nonce, `poweredByHeader:false`, HSTS/CORP no proxy, `PROFANUS_HOSTS` (421) | `tests/routes-hardening.test.ts`, `next.config.ts`, `middleware.ts` | **parcial** — HSTS só no Caddy (app não emite) |
| A03 | Software Supply Chain Failures | `.npmrc` (`ignore-scripts`, `save-exact`), lockfile, `npm audit` high 2→0 | `npm audit`, R09 | **parcial** — sem SBOM assinado, sem `npm ci` em CI |
| A04 | Cryptographic Failures | Argon2id m=19456, sha256 do token, AES-256-GCM com AAD+rotação | `tests/auth.test.ts`, `tests/crypto.test.ts` (6/6) | **coberto** (na app); TLS depende do proxy |
| A05 | Injection | zod em todas as fronteiras, Drizzle parametrizado, zero `sql` com interpolação de input, zero `eval` | grep + `tests/validation.test.ts` | **coberto** |
| A06 | Insecure Design | posse de ativo verificada por DNS TXT/.well-known antes de qualquer scan; limites por classe | `verify/route.ts`, `lib/edge-limit.ts` | **parcial** — planos/preço ainda mock |
| A07 | Authentication Failures | Argon2id, rotação de sessão, `__Host-sess`, rate limit por IP+identidade, timing igual | `tests/security-auth.test.ts` (8/8) | **parcial** — sem MFA/step-up, sem HIBP |
| A08 | Software or Data Integrity | cadeia de hash canónica no `audit_log`, HMAC ±300 s com store anti-replay | `tests/audit-canonical.test.ts`, `tests/hmac.test.ts` | **coberto** |
| A09 | Security Logging and Alerting | **era zero** (`grep console.` → nada) | — | **NOVO: `lib/security-log.ts`** + 3 testes; ligado ao middleware (429, bot-deny, trap, bad-host, 421, 414) |
| A10 | Mishandling of Exceptional Conditions | todos os handlers com `try/catch` e 500 genérico **sem stack**; gates com short-circuit; middleware falha fechado | `run-callback/route.ts`, R10 (curl: resposta 500 sem corpo técnico) | **coberto** — falta alerta quando o 500 dispara |

**Cobertura: 5 cobertos, 5 parciais, 0 em falta** (A09 era o único em falta e ficou coberto nesta ronda).

## CWE Top 25:2025 — só o que se aplica a uma app Next+Postgres

Aplicáveis (11): **CWE-862** (missing authorization) → `requireOrg` em cada rota, testado;
**CWE-352** (CSRF) → `assertSameOrigin`+`requireCsrf`, testado (403); **CWE-22** (path traversal)
→ nenhum `path.join` com input; `safeName` (basename+allowlist) em `lib/limits.ts`;
**CWE-502** (deserialization) → só `JSON.parse` sem `reviver`, schema zod a seguir;
**CWE-863** → `and(...)` com `org_id` em todas as queries de tenant; **CWE-20** → zod + validadores
de domínio/IP próprios; **CWE-284** → RLS + FORCE; **CWE-200** → só a mensagem, nunca `password_hash`
(testado); **CWE-306** → `/api/internal/run-callback` exige HMAC (401 sem ele);
**CWE-918** (SSRF) → `verify/route.ts`: `isPublicIp` com CGNAT, IPv4-mapped, NAT64, Teredo, 6to4,
ULA, link-local; DNS fixado (`lookup` pinned, anti-rebinding), timeout 4 s, cap 4 KiB, sem redirects;
**CWE-639** (IDOR por chave do utilizador) → `eq(assets.orgId, orgId)` na mesma query do `id`;
**CWE-770/400** (sem limite) → `lib/edge-limit.ts` + `lib/limits.ts` (413/415/414/429).

Não aplicáveis (14, com razão): CWE-787/125/120/121/122/416/476 (memória — não há, é TS); CWE-78/77/94
(comando/código — zero `exec`, zero `eval`); CWE-434 (upload — não há uploads); CWE-79 (XSS — zero
`dangerouslySetInnerHTML`, JSX escapa; o único conteúdo do utilizador em `<pre>` é texto).

**Cobertura: 11/11 aplicáveis.**

## As 10 CWEs típicas de API, com prova

| CWE | prova | veredicto |
|---|---|---|
| 639 IDOR | `verify/route.ts:372` usa `id` **e** `orgId` | coberto |
| 862 missing authz | 7 rotas, todas com `requireOrg`/HMAC | coberto |
| 798 hardcoded creds | grep `sk_/ghp_/AKIA` → 0 | coberto |
| 209 error leak | 500 devolve `{error:'Internal server error'}`, sem stack | coberto |
| 400/770 unbounded | corpo 8 KiB/16 KiB/4 MiB, 429 por classe | coberto |
| 1333 regex DoS | todas as regex são lineares (`^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$`) | coberto |
| **117 log injection** | **não havia log**; agora `sanitize()` mata CR/LF/controlo e corta a 200 | **corrigido nesta ronda** |
| 918 SSRF | `isPublicIp` + DNS fixado | coberto |
| 502 deserialization | `JSON.parse` + zod | coberto |
| **204 account enumeration** | registo responde 202 uniforme e a conta só nasce após confirmação do e-mail (`pending_registrations`) | **corrigido** |

## Corrigido nesta ronda

1. `lib/security-log.ts` (novo): uma linha JSON por evento de segurança, `sanitize()` contra
   CWE-117, contadores em memória (`countersSnapshot`). Ligado ao `middleware.ts` nos seis pontos
   de decisão (rate_limit, bot_deny, trap, bad_host, misdirected_host, uri_too_long).
2. `tests/security-log.test.ts` (3 testes: CRLF, corte, contagem, injeção de log falsa).
   `tsc --noEmit` limpo; `routes-hardening` + `security-log` = 7/7.

## Aberto (assumido, com nome)

- **CWE-204**: fechado com cadastro em duas etapas — 202 uniforme, token de 256 bits
  (sha256 no banco) e conta criada só após o clique; a senha é definida depois, o que
  também elimina o pre-hijacking.
- **A07**: sem MFA/step-up; sessões sem binding a IP/UA.
- **A09**: há linhas de log, mas **não há alerta** — falta um consumidor (journald → regra) que
  grite quando `rate_limit` ou `bot_deny` dispara N vezes.
- **A02**: HSTS/CSP-report só no proxy; a app não os emite sozinha.
