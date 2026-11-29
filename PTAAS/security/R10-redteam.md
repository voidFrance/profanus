# R10 — red team do próprio sistema (28/11/2026)

Alvo: build de produção (`next build` + `next start -H 127.0.0.1 -p 3200`), Postgres real
(container da R04, base `profanus`), mais um túnel reverso SSH para o `tisme` poder atacar
com o nuclei. Tudo medido, nada estimado.

## O que tentei, e o que aconteceu

| # | ataque | resultado |
|---|---|---|
| 1 | `GET /api/assets` sem cookie | **401** |
| 2 | cookie forjado `__Host-sess=AAAA` | **401** (antes, com a BD em baixo, era 500) |
| 3 | 6 MB no `POST /api/auth/register` | **413** |
| 4 | `POST /api/assets` com `<img src=x onerror=alert(1)>` | **400** (validado, não guardado) |
| 5 | `POST /api/assets` com `../../etc/passwd` | **400** |
| 6 | `POST /api/assets` sem `Origin` | **403** |
| 7 | `POST /api/assets` com `Origin: https://evil.example` | **403** |
| 8 | 26 logins com `X-Forwarded-For` a rodar | **25 limitados** — o limitador efetivo é por identidade (e-mail), não por IP |
| 9 | `GET /.env`, `/.git/HEAD`, `/package.json`, `main-app.js.map` | **404** os quatro |
| 10 | `Host: evil.com` | **421** (corrigido aqui, allowlist `PROFANUS_HOSTS`) |
| 11 | `Host:` vazio | **400** |
| 12 | URL de 10 KB | **414** |
| 13 | `TRACE /` | **500** — o Next não constrói `NextRequest` para TRACE; o proxy (deploy/Caddyfile) responde 405 |
| 14 | 200 GET concorrentes a `/dashboard` | todos limitados (429) e o processo estável |
| 15 | 20 logins em paralelo | 349 ms no total, RSS 198 MB, `/dashboard` responde 24 ms a seguir |
| 16 | **nuclei** (14 247 templates; tags cves, exposure, misconfig, default-login, xss, sqli, redirect) | **0 achados** (controlo positivo: o mesmo nuclei acha tech/waf em example.com) |

## Correção desta ronda

Allowlist de `Host` no middleware (`PROFANUS_HOSTS`, vírgula-separada, compara o hostname sem
porta): pedido com Host fora da lista devolve **421**, antes de qualquer handler. Sem isto, num
deploy sem proxy, o Host é escolhido pelo cliente — é a matéria-prima de poisoning de link em
e-mail e de cache poisoning quando houver cache.

## O que fica por fazer (com nome)

1. **`TRUST_PROXY`**: hoje `x-real-ip`/XFF são lidos com confiança. Atrás do Caddy está certo
   (ele reescreve o XFF); exposto direto, o cliente decide o IP. Ligar `PROFANUS_TRUST_PROXY=1`
   só quando há proxy — e a app tem de recusar arrancar com os dois desligados em produção.
2. **Limite por processo**: duas instâncias = teto a dobrar (o proxy segura, mas o app não sabe).
3. **Lockout por identidade**: quem souber o e-mail de um cliente tranca-o (é o preço do limiter
   por identidade; a saída é por IP + e-mail com histograma, não por e-mail só).
4. **Sem MFA/step-up** em ações de dinheiro; sessões sem binding a IP/UA; sem limite de sessões
   por utilizador.
5. **Credenciais de cliente**: a cifra existe (`lib/crypto.ts`) e ninguém a chama — falta a
   tabela `client_secrets` com AAD por org/campo.
6. **Aplicar a R08**: `sudo bash scripts/harden-host.sh --apply`, `next start -H 127.0.0.1`,
   recriar o Postgres com `-p 127.0.0.1:5433:5432` (o DNAT do docker fura o firewall de input).

## Veredicto

Não consegui: autenticar sem sessão, saltar o tenant, injetar HTML nem path, forjar CSRF, passar
o limite de corpo, obter stack trace, ler ficheiros do repo, nem encontrar uma misconfiguração
conhecida com o nuclei. O que ainda me dá vantagem é **infraestrutura** (R08 não aplicada) e
**autenticação fraca por omissão** (sem MFA), não o código da aplicação.
