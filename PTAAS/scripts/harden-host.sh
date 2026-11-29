#!/usr/bin/env bash
# Profanus — endurecimento do host, idempotente. Por omissão só MOSTRA (dry-run).
#   ./harden-host.sh            # mostra o que faria e o estado atual
#   ./harden-host.sh --apply    # aplica (ufw + sysctl + nftables opcional)
set -uo pipefail
APPLY=0; [ "${1:-}" = "--apply" ] && APPLY=1
run() { if [ "$APPLY" = 1 ]; then echo "  \$ $*"; "$@" || echo "  ! falhou: $*"; else echo "  (dry) $*"; fi; }
say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }

say "1. Quem escuta em quê (o backend não pode estar em 0.0.0.0)"
ss -ltnp 2>/dev/null | awk 'NR==1 || /LISTEN/' | grep -E ':(3100|3000|5432|5433|3306|3307|80|443)\b' || echo "  (nada relevante)"

say "2. Next: ligado ao loopback?"
if ss -ltnp 2>/dev/null | grep -q '0.0.0.0:3100\|\*:3100'; then
  echo "  PROBLEMA: 3100 escuta em todas as interfaces."
  echo "  correção: next start -H 127.0.0.1 -p 3100   (deploy/profanus.service já o faz)"
else
  echo "  ok: 3100 só no loopback"
fi

say "3. Docker: portos publicados em 0.0.0.0 (o DNAT escapa ao ufw/nft input)"
if command -v docker >/dev/null 2>&1; then
  docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -E '0\.0\.0\.0|:::' || echo "  ok: nada publicado em todas as interfaces"
  echo "  correção (recriar o container):  -p 127.0.0.1:5433:5432"
fi

say "4. Postgres: escuta e role"
pg_isready -h 127.0.0.1 -p 5433 -t 3 2>/dev/null || echo "  (sem Postgres local na 5433)"
echo "  role da app tem de ser NOBYPASSRLS:  SELECT rolname, rolbypassrls FROM pg_roles WHERE rolname='pf_app';"

say "5. firewall (nftables é a fonte de verdade; NÃO ligar ufw em paralelo)"
if sudo -n nft list table inet profanus >/dev/null 2>&1; then
  echo "  ok: table inet profanus carregada"
  echo "  atualizar: sudo nft -f deploy/nftables.conf && sudo nft -f deploy/response.nft"
else
  echo "  nftables por aplicar: sudo nft -c -f deploy/nftables.conf && sudo nft -f deploy/nftables.conf"
  echo "  resposta ativa:       sudo nft -c -f deploy/response.nft && sudo nft -f deploy/response.nft"
fi
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q 'Status: active'; then
  echo "  AVISO: ufw está ativo além do nftables. Escolhe UM (este runbook usa nftables)."
  echo "  desligar: sudo ufw disable   (antes, confirma que o nftables está aplicado)"
else
  echo "  ok: ufw inativo/ausente"
fi

say "6. sysctl (anti-DDoS básico, estável)"
declare -A SYS=(
 [net.ipv4.tcp_syncookies]=1
 [net.ipv4.tcp_max_syn_backlog]=4096
 [net.ipv4.tcp_fin_timeout]=15
 [net.ipv4.tcp_keepalive_time]=300
 [net.ipv4.conf.all.rp_filter]=1
 [net.ipv4.conf.all.accept_redirects]=0
 [net.ipv4.conf.all.accept_source_route]=0
 [net.ipv4.icmp_echo_ignore_broadcasts]=1
 [net.core.somaxconn]=4096
 [net.ipv4.ip_local_port_range]="10240 65000"
)
for k in "${!SYS[@]}"; do
  cur=$(sysctl -n "$k" 2>/dev/null || echo "?")
  if [ "$cur" = "${SYS[$k]}" ]; then echo "  ok $k=$cur"; else
    echo "  ajustar $k: $cur -> ${SYS[$k]}"
    run sysctl -w "$k=${SYS[$k]}"
  fi
done

# Persistência: sysctl -w perde-se no reboot. O ficheiro é a fonte para o próximo arranque.
if [ "$APPLY" = 1 ]; then
  TMP=$(mktemp)
  {
    echo "# Profanus — sysctl (gerado por harden-host.sh)"
    for k in "${!SYS[@]}"; do echo "$k = ${SYS[$k]}"; done
  } > "$TMP"
  install -m 0644 "$TMP" /etc/sysctl.d/99-profanus.conf 2>/dev/null || sudo install -m 0644 "$TMP" /etc/sysctl.d/99-profanus.conf
  echo "  escrito /etc/sysctl.d/99-profanus.conf"
  rm -f "$TMP"
else
  echo "  (dry) escreveria /etc/sysctl.d/99-profanus.conf"
fi

say "7. SSH"
echo "  PasswordAuthentication: $(sshd -T 2>/dev/null | awk '/^passwordauthentication/{print $2}' || echo '?')"
echo "  PermitRootLogin:        $(sshd -T 2>/dev/null | awk '/^permitrootlogin/{print $2}' || echo '?')"
echo "  (recomendado: no / prohibit-password; validar com 'sshd -t' antes de reload)"

say "8. fail2ban (SSH + 429 repetidos)"
command -v fail2ban-client >/dev/null 2>&1 && fail2ban-client status || echo "  fail2ban ausente (instalar: apt install fail2ban)"

say "9. Caddy na frente"
command -v caddy >/dev/null 2>&1 && caddy version || echo "  caddy ausente — deploy/Caddyfile pronto, instalar com xcaddy + mholt/caddy-ratelimit"

say "10. Portas abertas vistas de dentro (todas)"
if command -v nmap >/dev/null 2>&1; then
  nmap -Pn -p- --min-rate 8000 -T4 127.0.0.1 2>/dev/null | awk '/^[0-9]+\/tcp/ && /open/ {print "  "$0}'
else
  echo "  nmap ausente — a usar ss:"
  ss -ltn 2>/dev/null | awk 'NR>1 {print "  "$4}'
fi

[ "$APPLY" = 1 ] && echo && echo "Aplicado. Re-testar com nmap de fora e com ss. Para a firewall completa: nft -f deploy/nftables.conf"
exit 0
