# R08 — exposição do backend e do host (28/11/2026)

Regra do dono: **ninguém chega ao backend**. O que se segue é o estado medido e o conjunto que o fecha.

## 1. O que está exposto HOJE (medido)

| origem | porta | serviço | prova |
|---|---|---|---|
| Tailscale `100.116.141.45` | **3100** | Next (`next-server`, pid 135290) | `curl http://100.116.141.45:3100/dashboard` → **200** |
| LAN `192.168.1.75` | **3100** | Next | `curl http://192.168.1.75:3100/dashboard` → **200** |
| Tailscale | **5433** | Postgres (container `pf-rls`) | `pg_isready -h 100.116.141.45 -p 5433` → *accepting connections* |
| LAN | **5433** | Postgres | idem, e `psql` entra com a password do teste |
| Tailscale | **3307** | MySQL (`mellsell-mysql`) | nmap `open` |
| localhost | 3306, 5439, 8787, 33–42 mil | mysql, ? , ? , MCP/agy | `nmap -Pn -p- 127.0.0.1` |

`ss -ltnp`: `*:3100` e `0.0.0.0:5433`, `[::]:5433`, `0.0.0.0:3307` — três serviços em todas as interfaces.
Do lado de fora (via Tailscale) **22, 80, 443 estão fechados** — ou seja, hoje o backend é alcançável e o
frente (proxy) não existe.

## 2. O furo que o firewall não tapa

`docker run -p 5433:5432` publica em `0.0.0.0` e o DNAT do docker acontece em `nat/prerouting → forward`,
**fora** da chain `input`. Um `ufw`/`nftables` de input bem feito **deixa a 5433 aberta na mesma**.
Duas correções válidas (escolher uma, não as duas):
1. publicar ligado ao loopback: `-p 127.0.0.1:5433:5432` (recomendado; o proxy e a app falam por localhost);
2. regra em `forward`: `ip daddr <ip-do-host> tcp dport 5433 drop`.

## 3. O conjunto que fecha (ficheiros prontos)

| ficheiro | o que faz |
|---|---|
| `/home/teteu/profanus/PTAAS/deploy/Caddyfile` | TLS + h2/h3, `max_size 5MB` (coerente com a ronda 05), **rate limit no proxy** (120/10 s por IP, 20/min em `/api/auth/*`), timeouts de cabeçalho/corpo, métodos permitidos, headers completos (HSTS, CSP, COOP/COEP/CORP, Permissions-Policy), `-Server`, e um `:443` que responde 421 a Host desconhecido |
| `/home/teteu/profanus/PTAAS/deploy/profanus.service` | `next start -H 127.0.0.1` (o processo deixa de ver a rede), user dedicado, `ProtectSystem=strict`, `PrivateTmp`, `NoNewPrivileges`, `CapabilityBoundingSet=` vazio, `SystemCallFilter=@system-service`, `MemoryMax=1G`, `TasksMax=512`, `UMask=0077` |
| `/home/teteu/profanus/PTAAS/deploy/nftables.conf` | default drop; aceita 80/443, SSH com `limit rate over 10/minute`, Tailscale; **3100 e 5433 não estão abertos**; aviso explícito do DNAT do docker |
| `scripts/harden-host.sh` | auditoria idempotente + `--apply`: ufw (deny in, 22/80/443, tailscale0), sysctl anti-DDoS (syncookies, backlog, fin_timeout, somaxconn, port range), estado do SSH/fail2ban/Caddy, e `nmap` final |
| `deploy` + ronda 04 | Postgres com role `pf_app NOBYPASSRLS` (o RLS passa a valer mesmo com bug de app) |

## 4. Provado pelo script (`bash scripts/harden-host.sh`, dry-run)

- deteta `*:3100` e diz a correção;
- deteta `pf-rls 0.0.0.0:5433->5432` e `mellsell-mysql 0.0.0.0:3307->3306`, com o comando de recriação;
- sysctl: 5 ajustes por fazer (`tcp_fin_timeout 60→15`, `tcp_max_syn_backlog 512→4096`,
  `tcp_keepalive_time 120→300`, `ip_local_port_range`, `somaxconn` já em 4096), 5 já corretos;
- `fail2ban`: ausente; `caddy`: ausente (falta instalar `xcaddy` + `mholt/caddy-ratelimit`).

## 5. O que depende do root / do provedor (não feito por mim, de propósito)

1. **Aplicar** ufw/sysctl/nftables — `sudo` pede password nesta máquina (`nft -c -f` não correu). Comando: `sudo bash /home/teteu/profanus/PTAAS/scripts/harden-host.sh --apply`.
2. **Recriar** `pf-rls` com `-p 127.0.0.1:5433:5432` (hoje um fork da ronda 04 está a usá-lo).
3. **Matar o `next dev`** que está em `*:3100` e passar a `next start -H 127.0.0.1` (ou o `profanus.service`).
4. **DNS + TLS** do domínio (30 s com Caddy, mas exige o domínio a apontar para cá).
5. **fail2ban**: instalar e ligar a jail do sshd (e uma que leia os 429 do Caddy).

## 6. Depois do conjunto (esperado)

De fora vê-se 80/443 (proxy) e 22 (SSH com 10/min); 3100 e 5433 só desde o próprio host.
Nenhuma resposta com `Server:`/`X-Powered-By`. Um flood de 200 pedidos/IP recebe 429 no proxy **antes**
de tocar no Node, e o Node, se for atacado por outro caminho, tem `MemoryMax=1G` e `TasksMax=512` a segurá-lo.

## 11. Depois do --apply (medido a partir do tisme, 28/11 13:05Z)

| porta | via Tailscale (100.116.141.45) | via LAN (192.168.1.75) |
|---|---|---|
| 22 | fechada* | fechada |
| 80 / 443 | fechadas (sem Caddy) | fechadas |
| **3100** | **ABERTA** | fechada |
| 3200 | fechada (bind 127.0.0.1 — prova que `-H 127.0.0.1` funciona) | fechada |
| 3307 / 5433 / 8787 | fechadas | fechadas |

(*) SSH desta máquina vive no Tailscale; a partir da LAN não responde.

**Boa notícia**: o `deny (routed)` do ufw apanhou o DNAT do docker — 5433 e 3307 ficaram
inacessíveis de fora, mesmo com `docker-proxy` em `0.0.0.0`.

**Buraco que resta**: `ufw allow in on tailscale0` (regra herdada) deixa **todos** os portos no
Tailscale — por isso a 3100 responde. Corrigir (já está no script, aplicar de novo):

```
sudo ufw allow in on tailscale0 to any port 22 proto tcp
sudo ufw allow in on tailscale0 to any port 80 proto tcp
sudo ufw allow in on tailscale0 to any port 443 proto tcp
sudo ufw delete allow in on tailscale0
```

E o `next dev` da 3100 deve passar a `next start -H 127.0.0.1` (o unit systemd já o faz).
