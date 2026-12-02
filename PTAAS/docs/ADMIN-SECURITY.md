# Painel de admin — fronteira de segurança

Modelo de ameaça e evidências da fatia 1–2. Quem lê isto deve conseguir
derrubar cada afirmação com um comando, não acreditar no texto.

## Ativos

1. **Crédito** (conceder/estornar sem passar pelo gateway).
2. **Dados de outras orgs** (saldo, nome, alvos, fila).
3. **O papel de admin** — quem o tem alcança 1 e 2.

## Atores

- **Cliente comum** (sessão própria): não pode nada no painel.
- **Cliente com API key**: idem — a chave pertence a uma org, não carrega papel global.
- **Admin**: tudo, e é o alvo de quem quiser escalar.
- **Quem tem conexão ao banco** (um role criado amanhã, um backup mal configurado).

## A fronteira, e por que ela é essa

- **Só sessão tem papel.** `isAdminRequest` exige `auth.via === 'session'`; uma
  API key criada pelo admin não herda `is_admin`. Sem isso, a chave (que vive em
  CI, em scripts) valeria visão cross-org e ajuste de crédito.
- **Negar por padrão.** O gate roda antes de qualquer leitura; sem sessão 401,
  sem papel 403. Não existe caminho de escrita que não passe por ele.
- **A leitura cross-org só passa pela função.** `admin_overview()`, `admin_orgs()`
  e `admin_runs()` são `SECURITY DEFINER` com `search_path = public, pg_temp`,
  criadas por superuser. O RLS FORCE continua valendo para todo o resto.
- **A função não é pública.** O default do Postgres é `EXECUTE` para `PUBLIC`;
  a 0008 revoga e concede só aos roles do app (`pf_app`, `rls`), com `DO` block
  para o role que não existir. Um role novo sem grant recebe `permission denied`.
- **CSRF nas mutações.** `requireCsrfForRequest`: com `Origin`/`Sec-Fetch-Site`
  exige same-origin; sem eles, exige o double-submit `__Host-csrf`.
- **Erro do banco não vaza.** A rota de crédito mapeia dois erros conhecidos
  (`OrgNotFoundError`, `InsufficientBalanceError`) para 409 com mensagem nossa;
  qualquer outro vira `internal_error`, nunca `err.message`.

## Evidências (02/12/2026, dev)

| ataque | resultado |
|---|---|
| GET overview/orgs/runs sem sessão | 401 nas três |
| GET nas três com sessão sem `is_admin` | 403 nas três |
| GET nas três com API key do próprio admin | 403 nas três |
| POST credits com API key | 403 `Forbidden: operador do sistema` |
| POST credits sem `Origin` e sem token | 403 `Missing CSRF token` |
| POST credits com `Origin: https://evil.example` | 403 `Cross-origin request blocked` |
| POST credits com `Origin` correto | 201, saldo devolvido |
| `limit=abc` / `limit=999` / cursor lixo | 400 |
| POST credits em org inexistente | 409 `organização não existe`, corpo sem texto do banco |
| role novo chamando `admin_runs(1)` | `permission denied for function` |
| `prosecdef` / owner / `search_path` | `t` / `profanus` / `public, pg_temp` nas três |

## Riscos residuais (aceitos ou em aberto)

1. **Duplo clique = dois ajustes.** Não é idempotente. Mitigação contratual
   (botão desabilitado); solução real seria `Idempotency-Key` com
   `withIdempotency`, já existente.
2. **Sessão do admin = sessão do cliente** em duração. Não há 2FA, IP allowlist
   nem expiração curta. Decisão do operador.
3. **`is_admin` é um bit por usuário**, promovido por SQL. Não há rota que o
   escreva — o que é bom (não há caminho de auto-promoção) e ruim (não há
   auditoria da promoção). Se houver segundo operador, criar evento no `audit_log`.
4. **A função devolve agregado/linhas, não e-mail.** Se a tela passar a mostrar
   e-mail, é dado pessoal e muda a base legal (LGPD).
5. **Deploy:** a 0008 precisa ser aplicada por superuser
   (`docker exec -u postgres ... psql -f`); aplicada por `pf_app`, as listas
   voltam vazias com 200 — o modo de falha mais enganoso do sistema.

## Fatia jurídica (0009) — revisão de segurança

| ataque | resultado |
|---|---|
| run sem aceite (consent apagado por SQL) | 409 `consent_required`, antes de posse e autorização |
| `POST /api/consents` com API key de leitura | 403 `API key lacks 'write' scope` — era **500** antes da correção (ForbiddenError não tratada) |
| `POST /api/consents` sem `Origin` e sem token | 403 `Missing CSRF token` |
| `POST /api/consents` com versão inexistente | 422, campo `acceptedTerms` |
| `GET authorization-letter` de ativo de outra org | 404 |
| `escapeHtml('<img src=x onerror=…>')` | `&lt;img …&gt;`, `&` e `"` escapados; CSP `default-src 'none'` |
| `consents` para o role do app | INSERT sim; UPDATE e DELETE não; FORCE RLS ligado |

Notas de fronteira:
- O aceite exige **sessão** (não API key): uma chave não assina termos por alguém.
- `terms_versions` não tem RLS (é tabela pública de versões), com SELECT para o app
  e sem UPDATE/DELETE — o app não reescreve história.
- O volume de escrita de `consents` é limitado por rate limit por usuário e por IP.
- `signed_by_doc` passou a aceitar NULL; a declaração pelo console não identifica
  o signatário por documento — pendência jurídica, não técnica.

## Bateria de bypass (HTTP, 02/12/2026)

Tentativas de contornar a fronteira pela camada HTTP, contra o dev com as rotas novas.

| ataque | resultado | veredito |
|---|---|---|
| `POST/PUT/PATCH/DELETE /api/admin/overview` | 405 | método fechado |
| `GET /api/admin/credits` | 405 | método fechado |
| org A declara autorização no ativo da org B | 404 `Asset not found` | RLS segura o IDOR |
| `Origin: null` em `POST /api/consents` | 403 `Null origin blocked` | ok |
| `Sec-Fetch-Site: cross-site` em `POST /api/consents` | 403 `Cross-site request blocked` | ok |
| cookie+header CSRF iguais, **sem Origin** | 201 | double-submit vivo |
| cookie+header divergentes, sem Origin | 403 `CSRF token mismatch` | ok |
| preflight CORS de `evil.example` | sem `Access-Control-Allow-Origin` | browser não lê |
| 30 registros com o mesmo `x-real-ip` | 10×201, depois 429 | rate limit por IP |
| 30 registros com IPs distintos | 30×201 | limite é por IP (e por usuário) |
| clickjacking de `/admin` | CSP `frame-ancestors 'none'` | ok |
| cookies | `__Host-sess` HttpOnly/Secure/Lax; `__Host-csrf` Secure/Lax, não-HttpOnly | flags corretas |

### Dependências invisíveis (não são furos hoje, viram se o deploy mudar)

1. **O IP do aceite vem de `x-real-ip`.** No dev, mandei `203.0.113.77` e foi esse o valor gravado no
   `consents`. Em produção o Caddy **sobrescreve** (`header_up X-Real-IP {client_ip}`), e o app só
   escuta em 127.0.0.1. Se um dia a app for exposta direto, ou atrás de um proxy que apenas
   **adicione** o header, o IP de todos os aceites vira forjável — e ele é parte da prova jurídica.
   Prova de deploy: `curl -H 'X-Real-IP: 1.2.3.4' …` e conferir o valor gravado.
2. **Chave de API sem dono** (`userId` null) usa o aceite de **qualquer** usuário da org
   (`hasCurrentConsent`). Hoje toda chave nasce com dono; a regra é latente.
3. **Sessão de 7 dias** para o admin, sem reautenticação para conceder crédito.
