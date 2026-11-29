# R01 — Superfície de ataque e modelo de ameaça (Profanus PTaaS)

28/11/2026. Inventário lido do código, não de memória. Versões **instaladas** (`node_modules`):
`next 15.5.29` · `react 19.3.1` · `drizzle-orm 0.44.7` · `@node-rs/argon2 2.2.2` · `zod 4.6.7` · `pg 8.23.1`
(node 26.12, Python do motor 3.14 à parte).

## 1. Rotas (todas as que existem hoje)

| rota | método | auth | CSRF/origem | validação | escreve | rate limit |
|---|---|---|---|---|---|---|
| `/api/auth/register` | POST | — | **não** | zod | org+user+session (1 transação) | **não** |
| `/api/auth/login` | POST | — | `assertSameOrigin` | zod | session | `limitLoginIp` + `limitLoginEmail` |
| `/api/auth/logout` | POST | sessão | `requireCsrf` | — | revoga session | não |
| `/api/auth/session` | GET | sessão | — | — | — | não |
| `/api/assets` | GET | `requireOrg` | — | — | — | não |
| `/api/assets` | POST | `requireOrg` | `requireCsrf` | `parseBody` | asset + audit | não confirmado |
| `/api/assets/[id]/verify` | POST | `requireOrg` | `requireCsrf` | `parseParams` | asset + audit | `limitIpAndUser` |
| `/api/internal/run-callback` | POST | HMAC-SHA256 + ts (±300 s) | HMAC | zod | run/findings/coverage | não |

Server actions: nenhuma ainda (as páginas usam mock). `middleware.ts` **não** faz auth — só CSP por nonce.

## 2. Pontos que tocam rede e segredos

- **Rede de saída**: `verify` resolve DNS e faz GET ao host do cliente, com guarda SSRF (`isPublicIpv4` +
  IPv6/hextets, `dns.lookup` com timeout 4 s, 4 KiB máx, `MAX_WELL_KNOWN_BYTES`). `run-callback` recebe do motor.
  Falta: SSE para o run ao vivo (ainda não existe).
- **Segredos**: `PROFANUS_HMAC` (lib/hmac.ts), `password_hash` (Argon2), `verify_token` por ativo.
  `PROFANUS_KEY` (AES-256-GCM) **está declarado no `.env.example` e não é usado em lado nenhum** — as credenciais
  do cliente (para IDOR/BOLA) ainda não existem no schema.
- **Headers**: HSTS+preload, XCTO, Referrer-Policy, COOP (next.config) e CSP strict por nonce com
  `strict-dynamic`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'none'` (lib/csp.ts). Bom.

## 3. Modelo de ameaça

Ativos: conta e sessão; dados da org (ativos, runs, achados, relatórios); credenciais de cliente; tokens de posse; créditos/plano.
Adversários: (a) cliente malicioso de outra org; (b) bot/crawler; (c) **IA sem censura** a fazer scraping em massa e a
procurar endpoints; (d) atacante de força bruta/credenciais vazadas; (e) insider. Sem atacante com acesso ao host.
Piores consequências: 1) vazamento cross-tenant; 2) tomada de conta; 3) esgotar CPU/memória (Argon2 com 19 MiB por pedido) e
derrubar o serviço; 4) falsificar achado/relatório (integridade do produto); 5) indisponibilidade do backend.

## 4. CVEs conhecidas da stack (pesquisa web, com data)

| pacote | versão | CVE/advisory | estado |
|---|---|---|---|
| next | 15.5.29 | CVE-2025-29927 — bypass de auth em middleware, afeta <15.2.3 | **não afetado** [VERIFICADO cvefeed.io/vuln/detail/CVE-2025-29927] |
| next | 15.5.29 | release de segurança de 03/11/2026 (16.4.5+15.5.29) | **na versão corrigida** [VERIFICADO centralcsp.com/en/blog/nextjs-vulnerabilities-2026] |
| next | 15.5.29 | 7 advisories de 30/09/2026 (SSRF em image optimization, cache poisoning SSG/ISR) corrigidos em 15.5.27 | **coberto** [VERIFICADO nextjs.org/blog/september-2026-security-release] |
| react | 19.3.1 | CVE-2025-55182 ("React2Shell") RSC RCE pré-auth, afeta 19.0.0/19.1.0/19.1.1/19.2.0 | **não afetado** [VERIFICADO react.dev/blog/2025/12/03] |
| drizzle-orm | 0.44.7 | **CVE-2026-39356** — identificadores SQL mal escapados (GHSA-gpj5-g38j-94v9), corrigido em 0.45.2 | **AFETADO pela versão**; hoje não explorável: só `desc(assets.createdAt)` e `asc(auditLog.id)`, identificadores estáticos |
| @node-rs/argon2 | 2.2.2 | nenhum advisory encontrado | [NÃO VERIFICADO — ausência de resultado não é prova] |
| zod | 4.6.7 | nenhum advisory encontrado | [NÃO VERIFICADO] |

## 5. Matriz ativo → ameaça → controlo → existe?

| ativo | ameaça | controlo que devia existir | existe? |
|---|---|---|---|
| dados da org | leitura cross-tenant | RLS com `SET LOCAL app.org_id` + role não-owner | parcial — `db/client.ts withTenant`, `db/policies.sql` a provar em R04 |
| sessão | tomada de conta | token ≥256 bits, hash, rotação, cookie `__Host-` | sim — `lib/auth.ts` (a provar em R03) |
| login | enumeração / timing | mesmo status e tempo ± | sim — `DUMMY_ARGON2_HASH` (login:71-79) |
| cadastro | spam/DoS | origem + rate limit + limite de corpo | **não** — `register/route.ts:46-49` |
| qualquer rota | corpo gigante | cap 1 MiB e 413 | **não** — nenhuma rota tem |
| API | rota nova nasce pública | teste que exige `requireOrg` por route.ts | **não** |
| backend | exposição direta | bind 127.0.0.1 + proxy + firewall + sem porta de BD pública | a definir/medir em R08 |
| relatório | falsificação | HMAC do motor + cadeia de auditoria | sim — `lib/hmac.ts`, `lib/audit.ts` (R09) |
| segredos do cliente | fuga | AES-256-GCM com chave fora do processo | **não** — `PROFANUS_KEY` sem uso |

## 6. As cinco lacunas mais graves

1. **`register` sem origem/CSRF, sem rate limit e sem limite de corpo** — cadastro em massa e DoS barato: cada pedido
   custa 19 MiB × 2 iterações de Argon2 antes de qualquer throttle (`register/route.ts:46-74`).
2. **Nenhuma rota limita o corpo.** `request.json()`/`request.text()` sem cap; no `run-callback` o HMAC é calculado
   sobre o corpo inteiro antes de saber o tamanho → 50 MB de POST consomem memória e CPU por pedido.
3. **O controlo de segredos prometido não existe**: `PROFANUS_KEY` no `.env.example`, zero uso de AES-GCM, e as
   credenciais do cliente (para IDOR/BOLA) ainda não estão no schema.
4. **Rota nova nasce pública**: o middleware só mete CSP, a auth é por rota. É imune ao CVE-2025-29927, mas não há
   teste que falhe se uma `route.ts` nova não chamar `requireOrg`.
5. **Orçamento por conta só existe no login e na verify**: `assets` POST e `run-callback` não têm quota, e não há
   limite global por IP (um bot a varrer 10 000 rotas não encontra nada que o pare).

## 7. Falhas comuns que a pesquisa encontrou (multi-tenant, 2025-2026)

- **RLS contornada por role/owner/BYPASSRLS e por `SET` em conexão partilhada**: numa série de 6 testes, 3 vazaram
  dados cross-tenant — policies ignoradas por views, `SET` de sessão a escapar do pooling, e roles que não estão sujeitas
  à policy [VERIFICADO keplaris.com/blogs/multi-tenant-saas-architecture, out/2026]. Consequência: `SET LOCAL`
  dentro de transação, `FORCE ROW LEVEL SECURITY`, e a app ligada com um role que **não** é owner das tabelas.
- **Cache partilhado sem `tenant_id` na chave** — o mesmo risco no SSR/RSC da app [VERIFICADO blog.fintel-analytics.com, ago/2026].
- **IDOR/BOLA em API REST** é a falha nº1 de SaaS multi-tenant em relatórios de 2026 [VERIFICADO nhimg.org, out/2026].

## 8. O que as próximas rondas têm de resolver

R03 auth (entropia, atributos do cookie, timing, força bruta) · R04 RLS provada com dois tenants reais e role não-owner ·
R05 injeção/validação (SSRF do verify, path traversal em nomes de evidência, header/CRLF) · R06 DDoS e exaustão (corpo, SSE,
Argon2, filas) · R07 bots e IA sem censura (WAF, robots, PoW, honeypot, allowlist de métodos) · R08 exposição do backend ·
R09 segredos/cripto/deps/supply chain (subir drizzle a 0.45.2) · R10 red team do próprio sistema.
