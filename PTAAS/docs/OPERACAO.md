# Profanus — runbook de operação

**Âmbito:** subir, verificar e derrubar a stack numa máquina limpa (Arch como referência;
adaptar os nomes de pacotes noutra distro). Cobre app Next.js, Postgres/RLS, systemd,
Caddy com HTTPS, nftables, resposta ativa, backup e rollback.

**Fonte de verdade:** `deploy/` e `scripts/` deste repositório. `app/` e `engine/` têm
donos próprios; este runbook não altera o código deles, mas aponta o que falta lá.

**Topologia**

```
Internet ──:80/:443──> Caddy (TLS, rate limit L7, headers)
                         │ 127.0.0.1:3100
                         ▼
                    Next.js (profanus, systemd)
                         │ 127.0.0.1:5433
                         ▼
                    Postgres 16 (RLS, role pf_app NOBYPASSRLS)

profanus-respond (root, CAP_NET_ADMIN) lê /var/log/profanus/app.log
  └─ bane em nft: table inet profanus_response (banned_ip/ip6/mac, TTL 1h)

nftables: table inet profanus — input default drop; 22 (limitada) + 80/443.
```

---

## 0. Sequência mínima (copiar por blocos)

```bash
# 1. utilizadores e diretórios
sudo useradd --system --home /srv/profanus --shell /usr/sbin/nologin profanus
sudo install -d -o profanus -g profanus -m 0750 /srv/profanus /srv/profanus/releases
sudo install -d -o root -g profanus -m 0750 /etc/profanus
sudo install -d -o root -g root -m 0755 /usr/local/lib/profanus
sudo install -d -o profanus -g profanus -m 0750 /var/log/profanus

# 2. base (uma vez)
sudo -u postgres psql -v ON_ERROR_STOP=1 -c \
  "CREATE ROLE pf_app LOGIN PASSWORD 'TROCAR' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;"
sudo -u postgres createdb -O pf_app -E UTF8 -T template0 profanus

# 3. release
REL=$(date -u +%Y%m%dT%H%M%SZ)
sudo install -d -o profanus -g profanus "/srv/profanus/releases/$REL"
sudo -u profanus git clone <repo> "/srv/profanus/releases/$REL/app"   # ou rsync
# (detalhe em §5: npm ci && npm run build && npm prune --omit=dev)

# 4. env (detalhe em §3) e migrações (§4)
sudo install -m 0600 -o root -g root /dev/null /etc/profanus/profanus.env
sudo -u profanus psql "$DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f "/srv/profanus/releases/$REL/app/db/migrations/0001_init.sql"
# ... 0002, policies.sql

# 5. systemd + Caddy + nft (detalhes §§6-8)
sudo install -m 0644 deploy/profanus.service deploy/profanus-respond.service /etc/systemd/system/
sudo install -m 0755 scripts/respond.py /usr/local/lib/profanus/respond.py
sudo install -m 0644 deploy/response.nft /etc/profanus/response.nft
sudo systemctl daemon-reload
sudo systemctl enable --now profanus profanus-respond
```

Não avançar sem §11 verde.

---

## 1. Pré-requisitos

| item | mínimo | verificar |
|---|---|---|
| Linux x86_64/arm64, systemd ≥ 250 | Arch atual | `systemctl --version` |
| Node.js | 22 LTS; este repo foi testado em 26.x (subir para 26.13.1+) | `node --version` |
| npm | vem com Node | `npm --version` |
| Postgres | 16 (cliente `psql`/`pg_dump` no host ou no container) | `psql --version` |
| Caddy | 2.8+ **compilado com** `mholt/caddy-ratelimit` | `caddy version` |
| nftables | 1.0.8+ (precisa de `destroy table`) | `nft --version` |
| Python | 3.11+ | `python3 --version` |
| utilitários | curl, openssl, tar, logrotate, ca-certificates | — |
| opcional | docker (só se a BD for container), fail2ban, arch-audit | — |
| DNS | `A`/`AAAA` para `profanus.com.br` e `www` | `dig +short profanus.com.br` |
| portas | 80 e 443 alcançáveis da Internet (ACME HTTP-01) | firewall do fornecedor |

Instalação (Arch):

```bash
sudo pacman -S --needed nodejs npm postgresql-libs nftables python curl openssl \
  logrotate ca-certificates
# Caddy oficial NÃO traz o rate limit; compilar com xcaddy:
sudo pacman -S --needed go
go install github.com/caddyserver/xcaddy/cmd/xcaddy@latest
~/go/bin/xcaddy build v2.10.2 --with github.com/mholt/caddy-ratelimit
sudo install -m 0755 ./caddy /usr/local/bin/caddy
```

Se o CDN/proxy do fornecedor estiver em modo "proxy" (Cloudflare laranja) durante a
primeira emissão, o HTTP-01 pode falhar. Emitir antes de ligar o proxy, ou usar DNS-01.

---

## 2. Layout, utilizadores e permissões

```
/srv/profanus/
  releases/<UTC>/{app/}        # builds imutáveis
  app -> releases/<UTC>/app    # symlink ativo (rollback = trocar o link)
/etc/profanus/
  profanus.env                 # root:root 0600 (segredos; o systemd lê antes de baixar o UID)
  response.nft                 # root:root 0644
/usr/local/lib/profanus/
  respond.py                   # root:root 0755 (NUNCA em /home)
/var/log/profanus/app.log      # profanus:profanus 0640, via LogsDirectory
/var/lib/profanus/respond-state.json  # root, via StateDirectory
/etc/caddy/Caddyfile           # root:root 0644
/var/lib/caddy/                # certificados ACME (backup!)
/var/log/caddy/profanus.log    # caddy:caddy, rotação nativa
```

Criar:

```bash
sudo useradd --system --home /srv/profanus --shell /usr/sbin/nologin profanus
sudo install -d -o profanus -g profanus -m 0750 /srv/profanus /srv/profanus/releases
sudo install -d -o root -g profanus -m 0750 /etc/profanus
sudo install -d -o root -g root -m 0755 /usr/local/lib/profanus
sudo install -d -o profanus -g profanus -m 0750 /var/log/profanus
```

O utilizador `profanus` não tem shell nem sudo. O `respond.py` corre como root **porque
nf/t netlink exige CAP_NET_ADMIN**; o binário/script tem de ser root-owned e fora de
diretórios de utilizador (ver §14, item 13).

---

## 3. Configuração — `/etc/profanus/profanus.env`

```dotenv
# Postgres — role da app, SEM bypass de RLS
DATABASE_URL=postgres://pf_app:SENHA_FORTE@127.0.0.1:5433/profanus

# 32 bytes (64 hex). Cifra AES-256-GCM de segredos de cliente.
PROFANUS_KEY=<openssl rand -hex 32>
# Só durante rotação de chave (a antiga decifra o legado):
# PROFANUS_KEY_PREVIOUS=<hex antigo>

# HMAC motor -> app (mínimo 32 caracteres aleatórios)
PROFANUS_HMAC=<openssl rand -base64 48>

# Allowlist de Host (o Caddy só encaminha estes; a app recusa o resto com 421)
PROFANUS_HOSTS=profanus.com.br,www.profanus.com.br
# Usado por /robots.txt e /sitemap.xml — TEM de ser o domínio real
PROFANUS_BASE_URL=https://profanus.com.br

NODE_ENV=production

# Execução e evidência (worker e app; ver app/.env.example):
# Evidência: OBRIGATÓRIA em produção (sem fallback), mesmo valor no app e no worker.
# O worker escreve (ReadWritePaths), o app só lê (ReadOnlyPaths). Dono/grupo `profanus`, dirs 2750:
#   install -d -m 2750 -o profanus -g profanus /var/lib/profanus/evidence
PROFANUS_EVIDENCE_DIR=/var/lib/profanus/evidence
# Motor remoto: em produção é `tisme` (ferramentas correm no host remoto com egress controlado).
# ATENÇÃO: o tisme tem de ter o cerco de egress instalado (nftables, uids prof-scan/prof-passive,
# /usr/local/sbin/profanus-egress, sudoers, ssh do motor para si mesmo). Sem isso as etapas
# saem como "Não testado" sem erro visível. Ver docs/INSTALAR-TISME.md e deploy/tisme/instalar.sh.
PROFANUS_ENGINE_REMOTE=tisme
# Runs de fixture/offline: NÃO definir em produção.
# PROFANUS_ALLOW_FIXTURE_RUNS=1
# Limites por organização (ativos em simultâneo / runs em 30 dias).
# PROFANUS_ORG_MAX_ACTIVE=
# PROFANUS_ORG_MAX_RUNS_30D=
# PROFANUS_WORKER_CONCURRENCY=2
```

O exemplo completo e comentado, sem valores reais, é `app/.env.example`; manter os dois
alinhados quando entrarem variáveis novas.

Gerar e instalar:

```bash
umask 077
{
  echo "DATABASE_URL=postgres://pf_app:$(openssl rand -base64 24 | tr -d '/+=')@127.0.0.1:5433/profanus"
  echo "PROFANUS_KEY=$(openssl rand -hex 32)"
  echo "PROFANUS_HMAC=$(openssl rand -base64 48 | tr -d '\n')"
  echo "PROFANUS_HOSTS=profanus.com.br,www.profanus.com.br"
  echo "PROFANUS_BASE_URL=https://profanus.com.br"
  echo "NODE_ENV=production"
} | sudo tee /etc/profanus/profanus.env >/dev/null
sudo chown root:root /etc/profanus/profanus.env
sudo chmod 0600 /etc/profanus/profanus.env
```

Notas:

- Valores com espaços/`#` têm de ser citados; o parser do systemd não é o do shell.
- `PROFANUS_KEY` aceita 64 hex **ou** base64 que decodifique para 32 bytes.
- Guardar uma cópia offline dos segredos: sem `PROFANUS_KEY` os segredos de cliente
  ficam irrecuperáveis; sem `PROFANUS_HMAC` o motor não entrega.
- `X-Real-IP` é aceite sem condição (`app/lib/client-ip.ts:25-28`); `PROFANUS_TRUST_PROXY`
  aparece no `SECURITY.md` mas **não é lido por código algum**. A proteção real é o bind
  em `127.0.0.1` e o Caddy a reescrever `X-Real-IP`/`X-Forwarded-For` (§7.3). Não expor o
  Next directamente à rede.
- O `.env` da app (`app/.env`) não é usado em produção; não o criar no release.

---

## 4. Base de dados, migrações e RLS

### 4.1 Criar base e role

Com Postgres local:

```bash
sudo -u postgres psql -v ON_ERROR_STOP=1 <<'SQL'
CREATE ROLE pf_app LOGIN PASSWORD 'SENHA_FORTE'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE DATABASE profanus OWNER pf_app ENCODING 'UTF8' TEMPLATE template0;
SQL
```

Com Docker (publicar **só no loopback**):

```bash
docker run -d --name profanus-db --restart unless-stopped \
  -p 127.0.0.1:5433:5432 \
  -e POSTGRES_USER=pf_app -e POSTGRES_PASSWORD='SENHA_FORTE' -e POSTGRES_DB=profanus \
  -v profanus_pg:/var/lib/postgresql/data \
  postgres:16@sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a
```

O digest está em `deploy/images.lock`. `-p 5433:5432` seria um furo: o DNAT do Docker
não passa pela chain `input` do nftables (§8).

### 4.2 Aplicar migrações (ordem obrigatória)

```bash
export DATABASE_URL='postgres://pf_app:SENHA_FORTE@127.0.0.1:5433/profanus'
APP=/srv/profanus/app

psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/migrations/0001_init.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/migrations/0002_apikeys_phases_evidence_idempotency.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/migrations/0003_finding_detail.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/migrations/0004_credits.sql"
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/policies.sql"
# Container de dev com role `rls` LOGIN NOBYPASSRLS (nao-superuser): grants antes
# de app/seed/testes; correr como `profanus` (dono das tabelas).
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$APP/db/grants.sql"
```

- `policies.sql` **depois** de 0002: ele ignora tabelas que ainda não existem, mas a
  cobertura final só fica completa se correr no fim. Depois de 0004 (créditos) ele
  **volta a correr** para cobrir `credit_wallets/transactions/reservations/payments`.
- `0004_credits.sql` cria também `credit_close_run` (settle/refund único de créditos)
  e semeia `credit_costs`/`credit_packages` — preços aprovados pelo dono em 29/11/2026.
- Não há journal do drizzle em `db/migrations` (`meta/_journal.json` ausente): **não**
  usar `drizzle-kit migrate` neste momento. Aplicar por `psql` e registar:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE IF NOT EXISTS schema_migrations (
  version text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO schema_migrations(version) VALUES ('0001'),('0002'),('0003'),('0004'),('policies'),('grants')
ON CONFLICT (version) DO NOTHING;
SQL
```

- `CREATE EXTENSION citext/pgcrypto` são extensões *trusted* no PG16; o dono da base
  consegue criá-las. Se a política do servidor não permitir, correr 0001 como superuser
  e o resto como `pf_app`.

### 4.3 Provar o RLS

```bash
psql "$DATABASE_URL" -c "
SELECT relname, relrowsecurity, relforcerowsecurity
FROM pg_class
WHERE relname IN ('users','assets','subscriptions','runs','findings','audit_log',
                  'api_keys','phases','evidence','idempotency_keys','coverage')
ORDER BY relname;"
```

Tudo `t | t`. E o teste que importa (não usar superuser — superuser ignora FORCE RLS):

```bash
psql "$DATABASE_URL" -c "SELECT current_user, current_setting('is_superuser');"  # pf_app | off
psql "$DATABASE_URL" -c "BEGIN; SET LOCAL app.org_id='00000000-0000-0000-0000-000000000000';
                         SELECT count(*) FROM findings; ROLLBACK;"                # 0
```

### 4.4 Processo oficial de migração

O processo oficial é **`psql -f`**, pela ordem de §4.2, com registo em `schema_migrations`.
Não existe `db/migrations/meta/_journal.json`, por isso **não** se usa `drizzle-kit migrate`
nem `drizzle-kit push` neste deploy. `db/schema.ts` é a referência de tipos; a verdade
aplicada é o SQL versionado em `db/migrations/` + `db/policies.sql`.

Migração nova: ficheiro novo em `db/migrations/`, `scripts/backup.sh`, `psql -f` com
`ON_ERROR_STOP=1`, `INSERT INTO schema_migrations(version)` e só depois o restart. Não há
migrações down: reverter é restore do dump (§12).

---

## 5. Build e release

```bash
REL=$(date -u +%Y%m%dT%H%M%SZ)
sudo install -d -o profanus -g profanus "/srv/profanus/releases/$REL"
sudo -u profanus git clone <repo> "/srv/profanus/releases/$REL/app"
cd "/srv/profanus/releases/$REL/app"

sudo -u profanus env NODE_ENV=production npm ci
sudo -u profanus env NODE_ENV=production npm run build
sudo -u profanus npm prune --omit=dev
```

- `npm ci` instala devDependencies (o `next build` precisa de TypeScript/Tailwind);
  `npm prune --omit=dev` remove-as depois do build.
- O build não deve precisar da BD; se uma rota tentar ligar no build, é bug de app.
- `.next` fica no release; o serviço escreve apenas em `.next/cache`.
- Ativar (troca atómica do symlink):

```bash
sudo ln -sfn "/srv/profanus/releases/$REL/app" /srv/profanus/app.new
sudo mv -Tf /srv/profanus/app.new /srv/profanus/app
sudo systemctl restart profanus
```

Guardar os últimos 3 releases para rollback (§12).

---

## 6. systemd

```bash
sudo install -m 0644 deploy/profanus.service        /etc/systemd/system/
sudo install -m 0644 deploy/profanus-respond.service /etc/systemd/system/
sudo install -m 0755 scripts/respond.py             /usr/local/lib/profanus/respond.py
sudo install -m 0644 deploy/response.nft            /etc/profanus/response.nft
sudo systemctl daemon-reload
sudo systemctl enable --now profanus
sudo systemctl enable --now profanus-respond
```

O que as units garantem (e porquê):

| controlo | efeito |
|---|---|
| `User=profanus` + `WorkingDirectory=/srv/profanus/app` | sem root; código fora do home |
| `Environment=NODE_ENV=production` | sem ramo de dev da CSP/middleware |
| `ExecStart=... -H 127.0.0.1 -p 3100` | backend inalcançável da rede |
| `NoNewPrivileges`, `CapabilityBoundingSet=` | sem setuid/caps |
| `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp` | FS quase todo read-only |
| `ReadWritePaths=/srv/profanus/app/.next/cache` | só a cache de ISR/imagens |
| `SystemCallFilter=@system-service` | syscalls de serviço apenas |
| `MemoryMax=1G`, `TasksMax=512`, `CPUQuota=200%` | um bug não engole o host |
| `LogsDirectory=profanus` + `StandardOutput/Error=append:` | `/var/log/profanus/app.log` para o respond.py |

Se a BD for um Postgres local (não Docker), acrescentar ordenação sem editar a unit:

```bash
sudo install -d /etc/systemd/system/profanus.service.d
sudo tee /etc/systemd/system/profanus.service.d/db.conf >/dev/null <<'EOF'
[Unit]
After=postgresql.service
Requires=postgresql.service
EOF
sudo systemctl daemon-reload
```

Verificar:

```bash
systemd-analyze verify /etc/systemd/system/profanus.service \
                       /etc/systemd/system/profanus-respond.service
systemctl status profanus profanus-respond --no-pager
journalctl -u profanus -n 50 --no-pager
```

**Nota de logs:** o stdout/stderr da app vai para ficheiro, não para o journal. O journal
só tem o ciclo de vida da unit. Não é erro; é o que permite ao `respond.py` ler `[sec]`.

---

## 7. Caddy — reverse proxy e HTTPS

### 7.1 Instalar o binário com o plugin

```bash
~/go/bin/xcaddy build v2.10.2 --with github.com/mholt/caddy-ratelimit
sudo install -m 0755 ./caddy /usr/local/bin/caddy
caddy version        # tem de listar o módulo? "caddy list-modules | grep rate_limit"
caddy list-modules | grep -i rate_limit
```

O binário oficial dos repositórios **não** traz `rate_limit`; com ele, `caddy validate`
falha em `rate_limit` e o serviço não arranca.

### 7.2 Configurar

```bash
sudo install -m 0644 deploy/Caddyfile /etc/caddy/Caddyfile
sudo install -d -o caddy -g caddy -m 0750 /var/log/caddy
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy       # depois de cada alteração
```

Caddy emite/renova o certificado sozinho. Alternativa sem service de distro:

```bash
sudo caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
```

### 7.3 O que o Caddyfile faz

- `strict_sni_host on` + allowlist na app: Host/SNI fora da lista não é servido.
- `request_body max_size 5MB` (acima do maior limite de rota, 4 MiB).
- `rate_limit`: 120 pedidos/10 s por IP e 20/60 s em `/api/auth/*`, com `ipv6_prefix 64`
  (impede rotação dentro de um `/64`).
- `header`: HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, COOP/COEP/CORP; remove `Server`/`X-Powered-By`.
- `log` com rotação nativa (50 MiB × 10, 30 dias).
- `reverse_proxy` com `X-Real-IP`/`X-Forwarded-For` = `{client_ip}` (respeita
  `trusted_proxies`), e remove `X-Forwarded-Host`.
- `:80` catch-all responde `421` a Host desconhecido. Em `:443` não há catch-all: sem
  certificado para o SNI, o handshake falha — melhor do que servir um certificado errado.

### 7.4 CSP: onde está e porquê não está no Caddyfile

A CSP é emitida **pela app, por nonce, em cada resposta** (`app/lib/csp.ts`, ligada em
`app/middleware.ts`). Se o Caddy também enviar uma CSP estática, o browser interseta as
duas e os scripts com nonce deixam de correr. Por isso o Caddyfile **não** define CSP.
Verificação em §11: exatamente uma linha `Content-Security-Policy` com `nonce-` e
`strict-dynamic`.

### 7.5 Atrás de Cloudflare/proxy público

`trusted_proxies static private_ranges` só confia em saltos privados. Se houver
Cloudflare à frente, acrescentar os ranges da Cloudflare (ou o módulo de trusted proxies
dinâmico). Caso contrário `{client_ip}` é o IP da Cloudflare e o rate limit passa a ser
global. Sem proxy público, a configuração atual está correta.

---

## 8. Firewall nftables e resposta ativa

### 8.1 Aplicar

```bash
sudo install -m 0644 deploy/nftables.conf /etc/nftables.conf
sudo nft -c -f /etc/nftables.conf          # validar
sudo systemctl enable --now nftables       # aplica no boot
sudo nft -f /etc/nftables.conf             # aplicar já (idempotente)
sudo nft list table inet profanus
```

- `destroy table inet profanus` (e não `flush ruleset`) preserva as tabelas do Docker e
  do Tailscale. Aplicar com containers a correr já não os deixa sem rede.
- `input` é `policy drop`; aceita loopback, established, ICMP essencial, 22 (10 novos/min
  por IP, v4 e v6), 80/443.
- `tailscale0` **não** é passe livre: só 22/80/443. 3100 e 5433 continuam fechados.
- `forward` aceita Docker; o DNAT de portas publicadas continua a ser o furo conhecido:
  publicar sempre `-p 127.0.0.1:...`.

### 8.2 Resposta ativa

```bash
sudo nft -c -f /etc/profanus/response.nft  # validar
sudo nft -f /etc/profanus/response.nft     # aplicar (o service também o faz no arranque)
sudo systemctl restart profanus-respond

python3 /usr/local/lib/profanus/respond.py --list
sudo python3 /usr/local/lib/profanus/respond.py --unban 203.0.113.9
sudo python3 /usr/local/lib/profanus/respond.py --dry-run --once
```

- Tabela separada `inet profanus_response`, prioridade `-10` (drop antes do filtro
  principal). Recarregar a firewall não apaga bans; recarregar `response.nft` apaga
  (TTL 1 h, é intencional).
- O serviço valida e carrega `response.nft` no `ExecStartPre`; sem isso, após reboot não
  havia sets e o `respond.py` falhava em silêncio.
- Allowlist: loopback, `::1`, `100.64.0.0/10` (Tailscale), `192.168.1.0/24`. Ajustar a
  LAN com `PROFANUS_ALLOW_CIDRS=10.0.0.0/8,...` no drop-in da unit.

Drop-in para a allowlist:

```bash
sudo install -d /etc/systemd/system/profanus-respond.service.d
sudo tee /etc/systemd/system/profanus-respond.service.d/allow.conf >/dev/null <<'EOF'
[Service]
Environment=PROFANUS_ALLOW_CIDRS=10.0.0.0/8,192.168.0.0/16
EOF
sudo systemctl daemon-reload && sudo systemctl restart profanus-respond
```

---

## 9. Backup e restore

### 9.1 Backup

`scripts/backup.sh` faz dump custom-format + configuração + dados do Caddy, com retenção.

```bash
sudo install -d -o root -g root -m 0700 /var/backups/profanus
sudo env DATABASE_URL='postgres://pf_app:...@127.0.0.1:5433/profanus' \
  PROFANUS_BACKUP_DIR=/var/backups/profanus RETENTION_DAYS=30 \
  scripts/backup.sh
```

Automatizar (diário 03:15 UTC):

```bash
sudo tee /etc/systemd/system/profanus-backup.service >/dev/null <<'EOF'
[Unit]
Description=Profanus backup
[Service]
Type=oneshot
EnvironmentFile=/etc/profanus/profanus.env
Environment=PROFANUS_BACKUP_DIR=/var/backups/profanus
ExecStart=/srv/profanus/app/scripts/backup.sh
EOF
sudo tee /etc/systemd/system/profanus-backup.timer >/dev/null <<'EOF'
[Unit]
Description=Profanus backup diário
[Timer]
OnCalendar=*-*-* 03:15:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
EOF
sudo systemctl daemon-reload && sudo systemctl enable --now profanus-backup.timer
```

Cobrir também:

- **Evidências do motor** (`evidence.path`, `PROFANUS_EVIDENCE_DIR` do worker): diretório
  fora do release/app (exemplo: `/var/lib/profanus/evidence`). Sem ele, os achados apontam
  para ficheiros que já não existem. Dono: worker/engine (W04); incluir no backup com os
  mesmos `RETENTION_DAYS` ou superiores.
- **Segredos** (`/etc/profanus/profanus.env`): cópia offline cifrada. Perder
  `PROFANUS_KEY` = perder segredos de cliente.
- **Certificados** (`/var/lib/caddy`): evita reemissão/rate limit ao restaurar.

Regra: um backup só conta depois de um restore testado (§9.2) numa base descartável.

### 9.2 Restore

```bash
sudo systemctl stop profanus
# Numa máquina nova, criar a role ANTES do restore (o dump não leva roles):
sudo -u postgres psql -c "CREATE ROLE pf_app LOGIN PASSWORD '...' NOBYPASSRLS;"
sudo -u postgres createdb -O pf_app profanus

pg_restore --clean --if-exists --no-owner --no-acl \
  -d 'postgres://pf_app:...@127.0.0.1:5433/profanus' /var/backups/profanus/db-<stamp>.dump

sudo systemctl start profanus
```

Restaurar configuração: extrair `etc-<stamp>.tgz` em `/`, `caddy-data-<stamp>.tgz` em
`/var/lib/caddy`, `env-<stamp>` para `/etc/profanus/profanus.env` (0600), `daemon-reload`,
`caddy validate` e subir.

---

## 10. Rotação de logs

| log | mecanismo | retenção |
|---|---|---|
| `/var/log/profanus/app.log` | logrotate `deploy/logrotate.profanus` (`copytruncate`) | 14 diários, compressão, `maxsize 50M` |
| `/var/log/caddy/profanus.log` | nativo do Caddy (`roll_size 50MiB`, `roll_keep 10`, 30 d) | 10 ficheiros |
| journal (units) | `/etc/systemd/journald.conf` → `SystemMaxUse=500M` | política do host |
| `respond-state.json` | estado pequeno, sem rotação | — |

Instalar o logrotate:

```bash
sudo install -m 0644 deploy/logrotate.profanus /etc/logrotate.d/profanus
sudo logrotate --debug /etc/logrotate.d/profanus
```

`copytruncate` é obrigatório porque o systemd mantém o fd aberto em `append:`; o
`respond.py` deteta truncagem (offset > tamanho) e recomeça do zero.

---

## 11. Verificação depois de subir

Correr com `BASE=https://profanus.com.br`.

### 11.1 Serviços e portas

```bash
systemctl is-active profanus profanus-respond caddy nftables
ss -ltnp | grep -E ':(3100|5432|5433)\b'
# esperado: 3100 em 127.0.0.1; 5433 em 127.0.0.1 (se Docker); 5432 ausente
sudo nft list table inet profanus
sudo nft list table inet profanus_response
```

### 11.2 Liveness e prontidão

```bash
# liveness: Caddy (estático) e Next (sem BD)
curl -fsS "$BASE/healthz"                              # ok, só prova o proxy
curl -fsS "$BASE/api/healthz"                          # {"status":"ok"}

# prontidão: SELECT 1 na BD com prazo de 2 s
curl -sS -w '\nHTTP %{http_code}\n' "$BASE/api/ready"  # 200 {"status":"ready","db":"ok"}

# corpo e cache das duas rotas da app
curl -sS -D - "$BASE/api/healthz" -o /dev/null | grep -Ei '^(HTTP|cache-control)'
curl -sS -D - "$BASE/api/ready"   -o /dev/null | grep -Ei '^(HTTP|cache-control)'

# directo ao Next, sem Caddy (com a allowlist activa, o Host tem de ser da lista)
curl -fsS -H 'Host: profanus.com.br' http://127.0.0.1:3100/api/healthz
curl -fsS -H 'Host: profanus.com.br' http://127.0.0.1:3100/api/ready

curl -fsS "$BASE/robots.txt" | head -20          # 200 = app + build OK
curl -fsS "$BASE/sitemap.xml" | head -20
curl -fsS -o /dev/null -w '%{http_code}\n' "$BASE/"   # 200
```

- `GET /api/healthz` prova o processo Next e não toca na BD. `GET /api/ready` faz
  `SELECT 1` com prazo de 2 s: 200 `{status:"ready",db:"ok"}` ou 503
  `{status:"not_ready",db:"unreachable"}`. Nenhum dos corpos contém DSN, host, utilizador,
  mensagem do driver ou stack; ambos levam `Cache-Control: no-store`.
- Se `/healthz` (Caddy) responde e `/api/ready` dá 503, o problema é a BD/DSN, não o proxy.
  O processo Next pode estar vivo: confirmar com `/api/healthz`.
- As rotas passam pelo middleware e gastam orçamento de edge (`app/lib/edge-limit.ts`):
  30 pedidos/min para UA de bot (ex.: `curl` com `Accept: */*`) e 120/min com
  `Accept: application/json`. Um monitor a cada 10 s cabe; vários monitores no mesmo IP,
  não. O `rate_limit` do Caddy é 120/10 s por IP.
- Com `PROFANUS_HOSTS` definido, pedidos directos a `127.0.0.1:3100` sem o `Host` da
  allowlist devolvem 421 — é o esperado (§7.3).
- Prova de 503 sem derrubar a BD: subir uma instância descartável com
  `DATABASE_URL=postgres://u:p@127.0.0.1:1/profanus` (porta fechada) e confirmar 503; ou
  apontar para um socket local que aceite e não responda ao handshake — 503 em ~2 s.

### 11.3 Headers de segurança e CSP

```bash
curl -sSI "$BASE/" | grep -Ei \
  'strict-transport|content-security|x-content-type|referrer-policy|permissions-policy|^server|^x-powered-by'
```

Esperado: HSTS `max-age=63072000; includeSubDomains`; `nosniff`;
`Referrer-Policy: no-referrer`; `Permissions-Policy` presente; **uma** CSP com
`nonce-...` e `strict-dynamic`; sem `Server` nem `X-Powered-By`.

### 11.4 Host desconhecido

```bash
curl -sS -o /dev/null -w '%{http_code}\n' -H 'Host: evil.example' http://127.0.0.1/
# 421
openssl s_client -connect 127.0.0.1:443 -servername evil.example </dev/null 2>&1 | \
  grep -E 'subject=|alert|error'   # sem certificado servido para o SNI errado
```

### 11.5 Rate limit (Caddy)

```bash
for i in $(seq 1 130); do
  curl -s -o /dev/null -w '%{http_code}\n' "$BASE/robots.txt"
done | sort | uniq -c
# esperado: maioria 200 e pelo menos um 429 (não correr em produção a sério)
```

### 11.6 Chave de API a funcionar

```bash
BASE=https://profanus.com.br
JAR=$(mktemp)
curl -sS -c "$JAR" -X POST "$BASE/api/auth/register" \
  -H 'content-type: application/json' -H "origin: $BASE" \
  -d '{"email":"ops@example.com","password":"TrocarJa12345","orgName":"Ops"}' ; echo
curl -sS -c "$JAR" -b "$JAR" -X POST "$BASE/api/auth/login" \
  -H 'content-type: application/json' -H "origin: $BASE" \
  -d '{"email":"ops@example.com","password":"TrocarJa12345"}' ; echo

KEY_JSON=$(curl -sS -b "$JAR" -X POST "$BASE/api/keys" \
  -H 'content-type: application/json' -H "origin: $BASE" -H 'sec-fetch-site: same-origin' \
  -d '{"name":"checkout"}')
TOKEN=$(printf '%s' "$KEY_JSON" | python3 -c 'import sys,json;print(json.load(sys.stdin)["token"])')

curl -sS -o /dev/null -w 'api key: %{http_code}\n' \
  -H "Authorization: Bearer $TOKEN" "$BASE/api/runs"       # 200
curl -sS -o /dev/null -w 'sem chave: %{http_code}\n' "$BASE/api/runs"   # 401
rm -f "$JAR"
```

O token só aparece uma vez no `POST /api/keys`; guardar no gestor de segredos.

### 11.7 Callback HMAC (motor -> app)

Assinar `ts.body` com SHA-256 HMAC do `PROFANUS_HMAC`:

```bash
TS=$(date +%s)
BODY='{"runId":"<uuid>","orgId":"<uuid>","stage":"E1","state":"running"}'
SIG=$(printf '%s.%s' "$TS" "$BODY" | openssl dgst -sha256 -hmac "$PROFANUS_HMAC" -hex | awk '{print $2}')
curl -sS -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/internal/run-callback" \
  -H 'content-type: application/json' -H "x-prof-ts: $TS" -H "x-prof-sig: $SIG" \
  -d "$BODY"
# 200 com run existente; 401 com assinatura/ts errados; repetir o mesmo ts -> 401 replay
```

### 11.8 RLS e logs

```bash
psql "$DATABASE_URL" -c "SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class
  WHERE relname IN ('findings','runs','api_keys','audit_log');"   # t|t
sudo tail -n 20 /var/log/profanus/app.log                          # linhas [sec] se houver ataque
sudo systemctl status profanus-respond --no-pager
sudo python3 /usr/local/lib/profanus/respond.py --list
```

Checklist final:

- [ ] `systemctl is-active` = active para app, respond, caddy, nftables
- [ ] 3100 e 5433 só em 127.0.0.1
- [ ] `/healthz`, `/robots.txt`, `/sitemap.xml`, `/` = 200
- [ ] `/api/healthz` = 200 e `/api/ready` = 200 (`db:"ok"`); 503 com a BD inacessível
- [ ] HSTS/CSP/nosniff/referrer/permissions presentes; sem `Server`
- [ ] Host desconhecido = 421
- [ ] chave API: 200 com Bearer, 401 sem
- [ ] callback HMAC: 200; replay: 401
- [ ] RLS `t|t` e teste com `pf_app` devolve 0
- [ ] backup correu e foi restaurado numa base de teste
- [ ] `respond.py --list` responde sem erro

---

## 12. Rollback

### App (rápido, sem perder dados)

```bash
ls -1 /srv/profanus/releases
sudo ln -sfn /srv/profanus/releases/<anterior>/app /srv/profanus/app.new
sudo mv -Tf /srv/profanus/app.new /srv/profanus/app
sudo systemctl restart profanus
curl -fsS https://profanus.com.br/robots.txt >/dev/null && echo OK
```

### Base de dados

Não há migrações down. Antes de cada migração: `scripts/backup.sh`. Para reverter:

```bash
sudo systemctl stop profanus
pg_restore --clean --if-exists --no-owner --no-acl -d "$DATABASE_URL" <dump-antes>
sudo systemctl start profanus
```

### Proxy / firewall

```bash
sudo cp /etc/caddy/Caddyfile.bak /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile && sudo systemctl reload caddy

sudo cp /etc/nftables.conf.bak /etc/nftables.conf && sudo nft -f /etc/nftables.conf
sudo nft delete table inet profanus_response    # desliga bans (TTL 1h de qualquer forma)
```

### Paragem total (ordem inversa)

```bash
sudo systemctl disable --now profanus profanus-respond
sudo systemctl stop caddy
sudo nft delete table inet profanus
sudo nft delete table inet profanus_response
# A BD e os dados ficam; para remover: pg_dropdb / docker rm -f profanus-db
```

Subir de novo: BD → Caddy → app → respond (o inverso).

---

## 13. Rotina

| quando | o quê |
|---|---|
| cada deploy | `backup.sh`, `caddy validate`, `systemd-analyze verify`, §11 |
| diário | backup (timer), `systemctl --failed`, espaço em `/var` |
| semanal | `scripts/check-updates.sh` (CVEs, pacotes, digests), revisão de bans |
| mensal | restore de teste, rotação de `PROFANUS_HMAC`, revisão de acessos |
| por trimestre | rotação de `PROFANUS_KEY` (usar `PROFANUS_KEY_PREVIOUS`), teste de rollback |

Rotação de chave (sem downtime):

1. `PROFANUS_KEY_PREVIOUS=<atual>`; `PROFANUS_KEY=<nova>`; `systemctl restart profanus`.
2. Re-cifrar os segredos existentes (job do engine/app) e confirmar leitura.
3. Remover `PROFANUS_KEY_PREVIOUS` e reiniciar.

---

## 14. Divergências encontradas e correções

Validação feita nesta máquina (28/11/2026):

- `caddy validate` (Caddy 2.10.2, imagem oficial): o Caddyfile original falhava com
  `cannot have 'servers' global options with duplicate listener addresses`. O corrigido
  valida; o bloco `rate_limit` foi validado contra a sintaxe do módulo (o binário de
  validação não tem o plugin — ver §7.1).
- `systemd-analyze verify`: as duas units passam (rc=0).
- `nft -c -f`: `nftables.conf` e `response.nft` passam (rc=0), com nftables 1.1.7.
- `respond.py`: `py_compile` e `--selftest` OK.

| # | ficheiro:linha (original) | problema | correção aplicada |
|---|---|---|---|
| 1 | `deploy/Caddyfile:8-16` | dois blocos globais `servers` sem endereço distinto → erro de listener duplicado | um único bloco `servers` global |
| 2 | `deploy/Caddyfile:28-36` | `servers`/`timeouts`/`max_header_size` dentro do site (não são diretivas de site) | movidos para o `servers` global |
| 3 | `deploy/Caddyfile:45,51` | `rate_limit` com `{remote_host}` ignora `trusted_proxies`; IPv6 roda dentro do /64 | `{client_ip}` + `ipv6_prefix 64` |
| 4 | `deploy/Caddyfile:85-86` | `X-Real-IP`/`XFF` com `{remote_host}` (IP do proxy, não do cliente) | `{client_ip}` |
| 5 | `deploy/Caddyfile:93-95` | catch-all `:80, :443`: em 443 não há certificado para SNI desconhecido; servia/configurava mal | catch-all só em `:80` (421); 443 sem catch-all |
| 6 | `deploy/Caddyfile` (sem log) | sem log de acesso nem rotação | bloco `log` com rotação nativa |
| 7 | `deploy/profanus.service:3` | `After=postgresql.service` pressupõe Postgres local; a BD é Docker/externa | removido; drop-in documentado (§6) |
| 8 | `deploy/profanus.service:11` | sem `NODE_ENV=production` explícito | `Environment=NODE_ENV=production` |
| 9 | `deploy/profanus.service:24` | `ProtectHome=read-only` mais fraco do que o necessário | `ProtectHome=yes` |
| 10 | `deploy/profanus.service:43` + `scripts/respond.py:30` | nada escrevia `/var/log/profanus/app.log`; o respond.py nunca veria eventos | `LogsDirectory` + `StandardOutput/Error=append:` |
| 11 | `deploy/profanus.service` | sem limites de arranque | `StartLimitIntervalSec/Burst`, `TimeoutStartSec` |
| 12 | `deploy/profanus-respond.service:9` | root executa script em `/home/teteu` (diretório do utilizador) → escalada | instalado em `/usr/local/lib/profanus`; `ProtectHome=yes` |
| 13 | `deploy/profanus-respond.service:14,8` | estado em `/home/.../run` e log assumido; sem state dir | `StateDirectory`/`PROFANUS_STATE=/var/lib/profanus` |
| 14 | `deploy/profanus-respond.service` | não carregava `response.nft` no boot → sets inexistentes | `ExecStartPre=nft -f /etc/profanus/response.nft` |
| 15 | `deploy/profanus-respond.service` | root com todas as caps e sem restrição de AF | `CAP_NET_ADMIN` só, `AF_NETLINK`, `PrivateTmp`, `Protect*` |
| 16 | `scripts/respond.py:27` | `TABLE=inet profanus` colidia com a firewall (o comentário dizia "separada") | `inet profanus_response` |
| 17 | `scripts/respond.py:33` | estado hardcoded em `/home/teteu/...` | `PROFANUS_STATE` (default `/var/lib/profanus`) |
| 18 | `scripts/respond.py:58` | `sudo -n` mesmo a correr como root | chamada direta a `nft` se `euid==0` |
| 19 | `scripts/respond.py:136,141` | IPv6 banido no set `ipv4_addr` → ban falhava sempre | escolha `banned_ip`/`banned_ip6` |
| 20 | `scripts/respond.py:39` | LAN fixa `192.168.1.0/24` | `PROFANUS_ALLOW_CIDRS` |
| 21 | `deploy/response.nft:2,5` | diz "tabela separada" mas usa `inet profanus` | `inet profanus_response` |
| 22 | `deploy/response.nft:24-33` | `iif lo accept` depois dos drops (um ban em loopback matava o host) | loopback aceite primeiro |
| 23 | `deploy/nftables.conf:5` | `flush ruleset` apaga tabelas do Docker/Tailscale | `destroy table inet profanus` |
| 24 | `deploy/nftables.conf:34` | `tailscale0` aceita tudo, incluindo 3100/5433 (contradiz SECURITY §3) | só 22/80/443 |
| 25 | `deploy/nftables.conf:26-28` | rate limit SSH só IPv4 | set/regra IPv6 acrescentados |
| 26 | `deploy/nftables.conf:36-38` | sem contador antes do drop (diagnóstico) | `counter drop` |
| 27 | `deploy/images.lock:14` | `postgres:<none>=sha256:...` (imagem dangling) | removida |
| 28 | `scripts/check-updates.sh:10-11` | `/tmp` fixo e `diff` lock-vs-local que divergia sempre | `mktemp`, `comm` em falta/extra |
| 29 | `scripts/harden-host.sh:31-41` | aplicava `ufw` em paralelo com nftables (dois gestores) | deteta nftables e não aplica ufw |
| 30 | `scripts/harden-host.sh:56-62` | `sysctl -w` não persistia no reboot | escreve `/etc/sysctl.d/99-profanus.conf` |

### Divergências fora do meu âmbito (app/engine)

| # | ficheiro:linha | problema | quem corrige |
|---|---|---|---|
| A1 | `app/.env.example` | faltavam `PROFANUS_HOSTS`, `PROFANUS_BASE_URL`, `PROFANUS_KEY_PREVIOUS` e as do worker | **fechado (W08)**: exemplo completo, comentado, sem valores reais |
| A2 | `app/lib/client-ip.ts:25-28` vs `SECURITY.md:27` | `PROFANUS_TRUST_PROXY` não existe no código; `X-Real-IP` é aceite sem condição | **aberto (app)**: documentado em §3 e §15; a proteção é o bind em loopback |
| A3 | `app/app/robots.ts:17`, `app/app/sitemap.ts:5` | default `profanus.com.br` ≠ hosts servidos (`profanus.com.br`) | aberto (W10) |
| A4 | `app/app/sitemap.ts:9-10` | anuncia `/precos` e `/docs`, que não existem → 404 no sitemap | aberto (W10) |
| A5 | `app/db/migrations/` | sem `meta/_journal.json`; `drizzle-kit migrate` não é usável | **fechado como decisão**: processo oficial é `psql -f` (§4.4) |
| A6 | ausente | não havia endpoint de prontidão com ping à BD (`/healthz` do Caddy é estático) | **fechado (W08)**: `GET /api/ready`, 200/503, prazo 2 s |
| A7 | `engine/` | caminho das evidências não está no backup deste runbook | engine |
| A8 | `deploy/Caddyfile` | exige build xcaddy; binário oficial não serve | operador (root) |

---

## 15. Pendências e quem tem de agir

**Operador (root, esta máquina/cliente):**

1. Criar DNS `A/AAAA` de `profanus.com.br` e `www`; abrir 80/443 no firewall do
   fornecedor.
2. Criar utilizador `profanus`, diretórios, role/base e escrever `/etc/profanus/profanus.env`.
3. Compilar o Caddy com `mholt/caddy-ratelimit` (§7.1) — sem isto a stack não sobe.
4. Aplicar systemd, nftables e o logrotate; correr §11.
5. Decidir se há Cloudflare: se sim, `trusted_proxies` tem de listar os ranges (§7.5).
6. Agendar backup e testar um restore antes de haver clientes.

**App (outro dono):** — estado em 28/11 após W08:

1. ~~Endpoint de prontidão com ping à BD~~ — **fechado**: `GET /api/ready` (§11.2); o
   `/healthz` estático do Caddy continua a ser só liveness do proxy.
2. Sitemap: criar `/precos` e `/docs` ou removê-los do `sitemap.ts` — **aberto** (W10).
3. Alinhar o default `PROFANUS_BASE_URL` (`app/app/sitemap.ts:5`, `app/app/robots.ts:17`)
   com `https://profanus.com.br` — **aberto** (W10); valor esperado em §3.
4. `PROFANUS_TRUST_PROXY` / confiança em `X-Real-IP` — **aberto**: não implementado;
   `app/lib/client-ip.ts:25-28` aceita `X-Real-IP` sem condição. Não expor o Next
   directamente; ver §3.
5. ~~Acrescentar as variáveis novas ao `.env.example`~~ — **fechado**: `app/.env.example`.
6. Journal de migrações drizzle — **fechado como decisão**: o processo oficial é
   `psql -f` com `schema_migrations` (§4.4); não usar `drizzle-kit migrate`.
7. Worker de execução (fila → engine → callback) — **em curso (W04)**: `PROFANUS_EVIDENCE_DIR`,
   `PROFANUS_ENGINE_REMOTE` e `PROFANUS_WORKER_CONCURRENCY` já estão documentadas em
   `app/.env.example`; a unit `deploy/profanus-worker.service` é entregue por W04.

**Engine (outro dono):**

1. Definir e documentar o diretório de evidências; incluí-lo no backup.

**Critério de "sobe e cai limpa":** §11 verde numa máquina limpa, `scripts/backup.sh`
com restore provado, e rollback de app executado uma vez (troca de symlink + restart)
sem intervenção manual na BD.

---

## 16. Hardening de 2026-12-03

### No repositório

- **Cadastro sem oráculo e sem pre-hijacking:** `POST /api/auth/register` responde
  `202 {"ok":true}` para e-mail novo ou existente; a conta só nasce em
  `GET /api/auth/verify-email` (token de 256 bits, sha256 no banco, 24 h) e a senha é
  definida depois, em `/redefinir`. Migração `0018_pending_registrations.sql`.
- **Reset de senha sob RLS:** a confirmação agora descobre a org, faz
  `set_config('app.org_id', …, true)` e confere `rowCount`; antes devolvia 200 sem
  trocar a senha quando o role era `NOBYPASSRLS`.
- **Sessão:** `revokeAllSessionsForToken` só aceita token vivo; token revogado/expirado
  não derruba mais as sessões novas.
- **Caddy:** `log_skip` para `/redefinir`, `/api/auth/verify-email`, `/p/*` e `/i/*`
  (token fora do access log); `trusted_proxies` só loopback + ranges publicados da
  Cloudflare e `client_ip_headers CF-Connecting-IP X-Forwarded-For`.
- **Segredos:** removido o bearer inline de `app/opencode.json` (agora
  `Bearer {env:THINKUI_MCP_TOKEN}`); `profanus.env` passa a `root:root 0600` e as units
  bloqueiam a leitura do ficheiro pelo processo.
- **Worker/backup:** `staleSec` nunca fica abaixo de `timeout + 5 min`; callback não
  segue redirects; evidências rejeitam symlink; backup inclui worker e evidências e
  falha se faltar artefacto; logrotate cobre `worker.log`.
- **CI:** `npm ci`, `npm audit --omit=dev --audit-level=high`, gitleaks e uma etapa
  `NOBYPASSRLS` para RLS/autenticação.

### Operador (fora do git)

1. **Cloudflare:** SSL/TLS **Full (strict)**, **Always Use HTTPS**, HSTS sem preload;
   fechar 80/443 da origem aos ranges da Cloudflare (ou Tunnel) e, se possível, ativar
   Authenticated Origin Pulls. Sem isso o IP real e o rate limit continuam errados.
2. **DNS:** DNSSEC na zona + DS no registrador; CAA para as CAs reais da origem e do
   edge; SPF/DKIM do Resend e DMARC com `rua`, evoluindo para `quarantine`/`reject`.
3. **E-mail:** instalar `RESEND_API_KEY`, `MAIL_FROM` (domínio verificado) e
   `MAIL_REPLY_TO` em `/etc/profanus/profanus.env`; sem isso cadastro e reset não saem.
4. **Deploy:** `npm ci`, migrações com role administrativo, `profanus-worker.service`,
   `profanus-check.timer`, logrotate e `scripts/backup.sh` com restore provado.
5. **Token thinkui:** revogar/rotacionar o bearer que estava em `app/opencode.json`,
   exportar `THINKUI_MCP_TOKEN` no ambiente e limpar o histórico Git se o repositório
   for partilhado.
6. **OpenCode:** o token antigo continua no histórico até reescrita; a revogação no
   fornecedor é obrigatória mesmo depois da remoção do ficheiro.

### Motor (engine)

- **Escopo:** `methods` aceita verbos HTTP e/ou classes; verbos limitam cada pedido,
  classes limitam o plano, `exclusions` remove classes e caminhos/URLs.
- **Rede:** `netguard` exige hostname do escopo (ou subdomínio) **e** interseção com os
  IPs verificados; redirects não trocam de vhost; subfinder e filtrado pelo apex;
  nuclei corre com `egress="target"`; a corrida usa socket com IP fixado e `n` ≤ 50;
  browser remoto recusa `file:`/`data:`/opções de Chromium e valida host/porta.
- **Tempo:** `deadline` do run e o menor entre `run_minutes` e `window_to`; e0/e1/e3
  cortam antes de ultrapassar a janela.
- **Evidência:** cookies/tokens/`Set-Cookie` são redigidos em `curl_of`,
  `report.md/json/sarif` e witnesses; valores de sessão ficam só num vault em memória
  para o replay; ffuf usa diretório aleatório por run (`umask 077`).
