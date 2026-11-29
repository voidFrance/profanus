# Profanus PTaaS — segurança, 10 rondas (28/11/2026)

Cada ronda tem um documento próprio em `security/R01..R10`, com comandos, saídas e números.
Regra da casa: **nada entra no relatório sem prova**; o que não foi provado está marcado como
"por provar" em vez de desaparecer.

| ronda | tema | prova principal |
|---|---|---|
| R01 | superfície e modelo de ameaça | 94 linhas, inventário lido do código; CVEs da stack checadas (Next 15.5.29 e React 19.3.1 **não** afetados por CVE-2025-29927 e CVE-2025-55182) |
| R02 | ferramentas do motor | naabu, tlsx, semgrep, osv-scanner, syft, testssl.sh, jwt_tool, arjun, s3scanner instaladas e provadas no tisme |
| R03 | authn/sessão | Argon2id 24,5 ms; 256 bits; cookie `__Host-`; timing igual para e-mail inexistente |
| R04 | RLS multi-tenant | 7/7 casos contra Postgres real; vazamento do `coverage` encontrado e fechado |
| R05 | injeção/validação | 413/415/400 provados com curl; e-mail em NFD deixou de criar identidade dupla |
| R06 | DDoS/recursos | 200 pedidos → 43×200 + 157×429; 260 → teto exato em 240; Host/URL gigantes 400/414 |
| R07 | bots e IAs sem censura | 6 UAs → 6 orçamentos; bot sem sessão em `/api/*` → 401 sem tocar na BD; honeypot 6/min por 1 h |
| R08 | exposição do backend | 3100 e 5433 abertos na Tailscale/LAN **hoje**; Caddyfile, systemd e nftables prontos; DNAT do docker documentado |
| R09 | segredos/cripto/deps | AES-256-GCM com AAD e rotação (6/6), replay do HMAC fechado (5/5), `npm audit` high 2 → 0 |
| R10 | red team (eu) | 16 ataques; zero autenticação indevida, zero vazamento, zero injeção; nuclei 14k templates → 0 achados |

## "Ninguém tem acesso ao meu backend" — o que isso exige

1. O processo escuta só em `127.0.0.1` (`next start -H 127.0.0.1`) — hoje escuta em `*:3100`.
2. Caddy à frente com TLS, h2/h3, limite de corpo 5 MB, rate limit próprio, métodos permitidos.
3. nftables: 80/443 + SSH `limit rate over 10/minute`, default drop, 3100/5433 nunca abertos.
4. Postgres publicado com `-p 127.0.0.1:5433:5432` (o DNAT do docker passa ao lado do firewall de input).
5. systemd com `ProtectSystem=strict`, `NoNewPrivileges`, `MemoryMax=1G`, user dedicado.
6. `PROFANUS_HOSTS` na allowlist de Host; `X-Real-IP` é aceite sem condição porque a app escuta só
   em `127.0.0.1` e o Caddy reescreve o header — **nunca exponha a 3100**. (Não existe
   `PROFANUS_TRUST_PROXY`; ver `app/lib/client-ip.ts`.)

Aplicar: `sudo bash /home/teteu/profanus/PTAAS/scripts/harden-host.sh --apply` (dry-run por omissão).

## Achados e estado

**Fechados no código (com prova):** IP de rate limit falsificável; login sem CSRF; registo sem
limite; `last_seen` a escrever a cada pedido; sessão cacheável; nenhuma rota com limite de corpo;
HMAC calculado antes de conhecer o tamanho; e-mail sem normalização no login; `coverage` fora do
RLS; `current_setting` sem `missing_ok` (500 em vez de isolamento); `drizzle-orm` com
CVE-2026-39356; `postcss` high aninhado no `next`; `Host` sem allowlist.

**Implementado e testado, ainda não no fluxo do produto:** AES-256-GCM para credenciais de
cliente (falta a tabela `client_secrets`).

**Por aplicar (infraestrutura, precisa de root):** a lista do §"ninguém tem acesso".

**Residual, assumido:** limite por processo (multi-instância dobra o teto); lockout por e-mail;
sem MFA/step-up; sessões sem binding a IP/UA; sem HIBP; oracle de existência de conta no registo (409).

## Falhas futuras da stack (o que vigiar)

- Próximo/React: as duas famílias de CVE de 2025-2026 são *bypass de middleware* e *RSC deserialization*.
  A nossa versão está limpa hoje; a defesa durável é a auth por rota (`requireOrg`), não o middleware.
- Falta um teste que **falhe** quando uma `route.ts` nova não chama `requireOrg` — é o único
  controlo que impede a próxima rota de nascer pública.
- Drizzle: substituições SQL cruas são o próximo ponto (o CVE 0.44 foi exatamente isto).
- RLS: defende de bug de aplicação, não de role comprometida (`pf_app` pode pôr qualquer `app.org_id`).
- PTaaS/SaaS multi-tenant 2025-2026: IDOR/BOLA continua a ser a falha nº1 do setor; cache sem
  `tenant_id` na chave é a nº2.

## Estado verificado a 28/11, 13:20Z

- `npx tsc --noEmit`: **limpo**.
- `node --test tests/*.test.ts` com `DATABASE_URL` da role **pf_app** (NOBYPASSRLS): **76/80**.
  As 4 falhas são de **estado de fixture**, não de produto: `duplicate email 409` (a BD já tem o
  e-mail), `limitIpAndUser` (espera um valor de `Retry-After`), e `coverage`/`JOIN` (faltam linhas
  de `runs`/`coverage` semeadas). Nota operacional: com a role `rls` (superuser) o RLS **não isola**
  — superuser ignora FORCE RLS; é preciso testar sempre com `pf_app`.
- Build de produção sobe em `127.0.0.1:3200` com `DATABASE_URL` e `PROFANUS_HOSTS`; 16 ataques da
  R10 contra esse build, 0 sucessos.

## Rondas 11-15 e E2E (28/11, tarde)

| ronda | resultado |
|---|---|
| R11 CVEs | host sincronizado com o repo Arch; postgres 16.16, openssl 3.6.5, containerd 2.4.2 e docker 29.9.2 já com os fixes; Node 26.12 → 26.13.1 (16 CVEs, 7 high) e systemd 262.1 são as atualizações que importam; npm audit: 0 high, 4 moderate de dev |
| R12 CWEs | OWASP Top 10:2025 5 cobertos / 5 parciais; CWE Top 25 11/11 aplicáveis cobertos; a app **não tinha uma linha de log** → `lib/security-log.ts` com sanitização (CWE-117) ligado ao middleware |
| R13 resposta ativa | `deploy/response.nft` (sets `banned_ip`/`banned_mac` com TTL 1h, meter 100 pkt/s), `scripts/respond.py` (bane por `rate_limit`/`bot_deny`/honeypot, allowlist de loopback+tailnet+LAN, `--list/--unban/--dry-run`), fail2ban com jails sshd e profanus-sec; ban e unban provados |
| R14 cenários de Estado | 10 cenários, ordem de resistência declarada; 90% do dano é exaustão; o pior risco hoje era **não existir backup** |
| R15 host | sshd endurecido (root off, MaxAuthTries 3, kex/mac modernos), sysctl KSPP, journald persistente, auditd com regras, 17 imagens docker fixadas por digest, nft persistente após reboot, timer semanal de CVEs; lynis 71 → 72 |
| E2E | **28/28 PASS** — registo → login → ativo → posse → run → motor a sério → callback assinado → 6 achados na BD → cadeia de auditoria → UI → 6 ataques. Detalhe em `security/E2E.md` |

**Três bugs reais que só o E2E apanhou** (os testes unitários passavam):
1. `users` estava sob `FORCE RLS` → o login devolvia sempre "credenciais inválidas" quando a app corria com a role `pf_app`. Corrigido com a política `users_auth_lookup` (`USING (app_org_id() IS NULL)`), que só vale fora de `withTenant`.
2. **Não existia rota para criar um run** — o callback exigia um `run_id` que nada criava. Criada `POST /api/runs` (+ `GET`), com CSRF, quota 6/h por utilizador e auditoria.
3. O teste de idempotência reutilizava o mesmo timestamp → batia no anti-replay (401). A idempotência certa prova-se com assinatura nova; o replay, com a mesma.
