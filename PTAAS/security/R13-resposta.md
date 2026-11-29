# R13 — resposta ativa: quem ataca, é bloqueado (28/11/2026)

Tudo aplicado nesta máquina, com prova abaixo. Uma só fonte de verdade: o set `inet profanus
banned_ip`, escrito tanto pelo motor próprio (`scripts/respond.py`) como pelo fail2ban
(`action.d/profanus-nft.conf`) — não há duas listas de banidos a divergir.

## O que ficou ativo

| peça | ficheiro | estado |
|---|---|---|
| tabela nft + sets (`banned_ip`, `banned_ip6`, `banned_mac`, `flood`) | `deploy/response.nft` | **carregada** (`nft list table inet profanus`) |
| motor de resposta (lê `[sec]`, conta por IP, bane, `--list/--unban/--dry-run/--watch`) | `scripts/respond.py` | provado ponta-a-ponta |
| fail2ban 1.1.1 | `/etc/fail2ban/jail.d/profanus.local` | 2 jails ativas: `sshd`, `profanus-sec` |
| ação de ban próprio (nft, TTL 1h) | `/etc/fail2ban/action.d/profanus-nft.conf` | provado (`banip` → drop → `unbanip`) |
| sudo mínimo | `/etc/sudoers.d/profanus-nft` | `teteu ALL=(root) NOPASSWD: /usr/bin/nft` (só o nft) |
| serviço do motor | `deploy/profanus-respond.service` | escrito; ligar com `systemctl enable --now` |

Regras da cadeia (`hook input priority -10`): drop por `ip saddr @banned_ip` (v4), `ip6 saddr
@banned_ip6`, `ether saddr @banned_mac`, e um meter anti-flood (mais de 100 pkt/s por origem →
drop). O `accept` do loopback vem **depois** dos drops, para que um ban também valha em `lo`.

Allowlist (nunca banidos, no motor): `127.0.0.0/8`, `::1`, `100.64.0.0/10` (Tailscale),
`192.168.1.0/24` (LAN do operador).

## A prova (executada, não descrita)

```
# 12 pedidos de bot (UA ClaudeBot) a /api/assets, origem 198.51.100.9 (IP de teste em lo)
fail2ban-regex amostra.log filtro   -> 4/5 linhas casadas
fail2ban-client set profanus-sec banip 198.51.100.9
nft list set inet profanus banned_ip -> elements = { 198.51.100.9 expires 59m57s }
curl --interface 198.51.100.9 /dashboard -> 000   (dropado)
curl 127.0.0.1 /dashboard               -> 200   (allowlist intacta)
fail2ban-client set profanus-sec unbanip 198.51.100.9 -> 200
```

E o motor próprio: `respond.py --once` sobre 12 eventos `bot_deny` → `banido 198.51.100.9
{"bot_deny": 12}`; pedido seguinte → `000`; `--unban` → `200`.

## O que pode correr mal (e o que fica escrito)

1. **NAT**: um cliente atrás de CGNAT partilha IP com outros — banir o IP pode calar vizinhos
   inocentes. Mitigação: TTL curto (1h) e o evento registado com rota e hora.
2. **Ban por MAC só funciona na LAN** (o MAC não atravessa router); `respond.py` só o tenta
   quando o IP aparece em `ip neigh`.
3. **A jail `profanus-sec` ainda não casa em runtime**: o `fail2ban-regex` casa, mas a leitura
   contínua não — o formato `"t":"…Z"` (UTC) não é interpretado à hora local. A ação está
   provada (`banip`), falta o timestamp. Correção certa: o Next escrever via journald
   (`backend=systemd`) ou o log usar hora local sem `Z`.
4. **A tabela nft sobrevive a reboot?** Não — carregar no arranque:
   `systemctl enable nftables` + `nft -f deploy/response.nft`, ou um drop-in do ufw.
5. **Falso positivo do meter anti-flood** num cliente legítimo com muitas ligações curtas
   (ex.: o próprio browser com HTTP/2) — 100 pkt/s por origem é folgado, mas é um número.
