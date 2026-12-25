#!/bin/sh
# instalar.sh — poe o cerco de egress do motor Profanus no tisme.
# Ver docs/INSTALAR-TISME.md, que explica o modelo, as armadilhas e o diagnostico.
#
#   ./instalar.sh                 instala (pede sudo no tisme, num terminal)
#   ./instalar.sh --check         so verifica, nao muda nada (tambem precisa de sudo)
#   SUDO_PASS=... ./instalar.sh   instala sem terminal (sudo -S)
#
# Em producao o motor corre cada ferramenta por:
#   ssh tisme 'export PATH=$HOME/go/bin:...; sudo -n /usr/local/sbin/profanus-egress \
#              --run ID --class target|passive -- ...'
# Este script instala as pecas que isso exige e no fim faz o teste verdadeiro.
set -eu

SRC=${SRC:-$(cd "$(dirname "$0")" && pwd)}   # os ficheiros vivem ao lado deste script
HOST=${HOST:-tisme}
ENGINE_USER=${ENGINE_USER:-profanus}   # User= do profanus-worker.service
SSH_USER=${SSH_USER:-tisme}            # user do sudoers = user com que o motor faz ssh
SUDO_PASS=${SUDO_PASS:-}              # vazio = sudo pede no terminal
case "$HOST" in ''|-*|*[!A-Za-z0-9._@:-]*) echo "HOST invalido"; exit 1 ;; esac
case "$ENGINE_USER" in ''|-*|*[!A-Za-z0-9._-]*) echo "ENGINE_USER invalido"; exit 1 ;; esac
case "$SSH_USER" in ''|-*|*[!A-Za-z0-9._-]*) echo "SSH_USER invalido"; exit 1 ;; esac
case "${1:-install}" in --check|check) ACTION=check ;; *) ACTION=install ;; esac

ssh -o BatchMode=yes "$HOST" true || { echo "sem ssh para $HOST"; exit 1; }
TMP=$(ssh -o BatchMode=yes "$HOST" 'mktemp -d /tmp/profanus-egress.XXXXXX')
case "$TMP" in /tmp/profanus-egress.*) ;; *) echo "mktemp remoto falhou"; exit 1 ;; esac
trap 'ssh -o BatchMode=yes "$HOST" "rm -rf -- '\''$TMP'\''" >/dev/null 2>&1 || true' EXIT

# os ficheiros vao sempre: no --check servem para comparar com o que esta instalado
for f in profanus-egress profanus.nft; do
    cat "$SRC/$f" | ssh -o BatchMode=yes "$HOST" "cat > '$TMP/$f'" || exit 1
done

# O payload vai como ficheiro: o stdin do ssh fica livre para o sudo.
ssh -o BatchMode=yes "$HOST" "cat > '$TMP/payload.sh'" <<'REMOTE'
set -u
ok(){ printf '  ok    %s\n' "$*"; }
bad(){ printf '  FALTA %s\n' "$*"; FALTAS=$((FALTAS+1)); }
FALTAS=0
D=$TMPX
TOOLS_USER=${TOOLS_USER:-tisme}   # o user cujo ~/go/bin tem as ferramentas; o ssh do motor entra como ele
TARHOME=$(getent passwd "$TOOLS_USER" 2>/dev/null | cut -d: -f6)

# 1. nftables (o cerco e uma tabela nft por run)
NFTBIN=$(command -v nft 2>/dev/null || { [ -x /usr/sbin/nft ] && echo /usr/sbin/nft; })
if [ -n "${NFTBIN:-}" ]; then ok "nft ($($NFTBIN --version 2>&1 | head -1))"; else
    if [ "$ACTION" = check ]; then bad "nftables"
    elif command -v apt-get >/dev/null 2>&1; then
        { apt-get install -y nftables || { apt-get update && apt-get install -y nftables; }; } >/dev/null 2>&1 \
            && ok "nftables instalado (apt)" || bad "nftables (apt falhou)"
    elif command -v pacman >/dev/null 2>&1; then pacman -S --needed --noconfirm nftables >/dev/null 2>&1 && ok "nftables instalado (pacman)" || bad "nftables (pacman falhou)"
    elif command -v dnf >/dev/null 2>&1; then dnf install -y nftables >/dev/null 2>&1 && ok "nftables instalado (dnf)" || bad "nftables (dnf falhou)"
    else bad "nftables (sem gestor de pacotes conhecido)"; fi
fi

# 2. os dois uids que as regras usam (skuid em profanus.nft e systemd-run --uid)
for u in prof-scan prof-passive; do
    if getent passwd "$u" >/dev/null 2>&1; then ok "user $u"
    elif [ "$ACTION" = check ]; then bad "user $u"
    else useradd --system --home-dir "/home/$u" --no-create-home --shell /usr/sbin/nologin "$u" >/dev/null 2>&1 && ok "user $u criado" || bad "user $u"; fi
done

# 2b. casa (HOME 0700) e subdiretorios gravaveis para os uids do cerco
for u in prof-scan prof-passive; do
    UH="/home/$u"
    if [ "$ACTION" = check ]; then
        if [ -d "$UH" ] && sudo -u "$u" test -w "$UH" 2>/dev/null \
           && sudo -u "$u" test -w "$UH/.config" 2>/dev/null \
           && sudo -u "$u" test -w "$UH/tmp" 2>/dev/null; then
            ok "home $UH gravavel por $u"
        else
            bad "home $UH ausente ou nao gravavel por $u"
        fi
    else
        install -d -m 0700 -o "$u" -g "$u" \
            "$UH" "$UH/tmp" "$UH/.config" \
            "$UH/.config/subfinder" "$UH/.config/tlsx" "$UH/.config/katana" \
            "$UH/.config/ffuf" "$UH/.config/httpx" "$UH/.config/nuclei" \
            "$UH/.config/dnsx" "$UH/.cache" "$UH/.gau" \
            && sudo -u "$u" test -w "$UH" 2>/dev/null \
            && ok "home $UH (0700) e subdirs preparados para $u" \
            || bad "home $UH nao ficou gravavel por $u"
    fi
done

# 3. o worker corre como este user
if getent passwd "$ENGINE_USER" >/dev/null 2>&1; then ok "user do motor ($ENGINE_USER)"; else bad "user do motor ($ENGINE_USER)"; fi

# 3b. o ssh do motor para si mesmo: chave, config e known_hosts (o motor entra como $TOOLS_USER,
#     porque as ferramentas vivem no ~/go/bin dele e o PATH do tisme.py e $HOME/go/bin)
HOMEDIR=$(getent passwd "$ENGINE_USER" | cut -d: -f6)
if [ "$ACTION" = check ]; then
    if [ -f "$HOMEDIR/.ssh/id_ed25519" ] && [ -s "$HOMEDIR/.ssh/known_hosts" ] && grep -q "User $TOOLS_USER" "$HOMEDIR/.ssh/config" 2>/dev/null; then ok "ssh do motor para si mesmo"
    else bad "ssh do motor para si mesmo ($HOMEDIR/.ssh)"; fi
else
    install -d -m 0700 -o "$ENGINE_USER" -g "$ENGINE_USER" "$HOMEDIR/.ssh"
    [ -f "$HOMEDIR/.ssh/id_ed25519" ] || ssh-keygen -q -t ed25519 -N '' -C profanus-loopback -f "$HOMEDIR/.ssh/id_ed25519" >/dev/null 2>&1
    printf 'Host %s\n    User %s\n    IdentityFile %s/.ssh/id_ed25519\n    BatchMode yes\n' \
           "$HOST" "$TOOLS_USER" "$HOMEDIR" > "$HOMEDIR/.ssh/config"
    ssh-keyscan -t ed25519,rsa "$HOST" 2>/dev/null > "$HOMEDIR/.ssh/known_hosts"
    chown -R "$ENGINE_USER:$ENGINE_USER" "$HOMEDIR/.ssh"
    chmod 0700 "$HOMEDIR/.ssh"; chmod 0600 "$HOMEDIR/.ssh/config" "$HOMEDIR/.ssh/known_hosts" "$HOMEDIR/.ssh/id_ed25519"
    TARHOME=$(getent passwd "$TOOLS_USER" | cut -d: -f6)
    install -d -m 0700 -o "$TOOLS_USER" -g "$TOOLS_USER" "$TARHOME/.ssh"
    touch "$TARHOME/.ssh/authorized_keys"; chown "$TOOLS_USER:$TOOLS_USER" "$TARHOME/.ssh/authorized_keys"; chmod 0600 "$TARHOME/.ssh/authorized_keys"
    PUB=$(cat "$HOMEDIR/.ssh/id_ed25519.pub")
    grep -qF "$PUB" "$TARHOME/.ssh/authorized_keys" 2>/dev/null || printf '%s profanus-loopback\n' "$PUB" >> "$TARHOME/.ssh/authorized_keys"
    if [ -s "$HOMEDIR/.ssh/known_hosts" ]; then ok "ssh do motor: chave, config (User $TOOLS_USER) e known_hosts"; else bad "ssh do motor: ssh-keyscan nao devolveu chave"; fi
fi

# 3c. as ferramentas tem de ser executaveis pelos uids do cerco (prof-scan/prof-passive),
#     senao o wrapper arma as regras e o comando morre com 127 dentro do cerco
TOOLBIN=$TARHOME/go/bin/subfinder
if [ -x "$TOOLBIN" ]; then
    if sudo -u prof-passive test -x "$TOOLBIN" 2>/dev/null; then ok "ferramentas atravessaveis pelos uids do cerco"
    elif [ "$ACTION" = check ]; then bad "uids do cerco nao atravessam $TARHOME (chmod o+x)"
    else
        chmod o+x "$TARHOME" && sudo -u prof-passive test -x "$TOOLBIN" 2>/dev/null \
            && ok "o+x em $TARHOME: os uids do cerco alcancam as ferramentas" || bad "uids do cerco nao atravessam $TARHOME"
    fi
elif [ "$ACTION" = check ]; then bad "subfinder em $TOOLBIN"
else bad "subfinder em $TOOLBIN"; fi

# 3a. com que user o ssh do motor entra de facto (o ~/.ssh/config dele manda; -G resolve)
if [ "$(id -u)" = 0 ] && getent passwd "$ENGINE_USER" >/dev/null 2>&1; then
    EFF=$(sudo -H -u "$ENGINE_USER" ssh -G "$HOST" 2>/dev/null | awk '$1=="user"{print $2; exit}')
    if [ -n "${EFF:-}" ] && [ "$EFF" != "$SSH_USER" ]; then
        printf '  nota  o ssh de %s para %s entra como %s, nao %s -- a regra de sudo vai para %s\n' \
               "$ENGINE_USER" "$HOST" "$EFF" "$SSH_USER" "$EFF"
        SSH_USER=$EFF
    elif [ -n "${EFF:-}" ]; then ok "ssh do motor entra como $EFF"; fi
fi

# 4. o binario
# 3d. os resolvers que o cerco deixa usar: os do host + 127.0.0.53 (systemd-resolved).
# Sem isto o DNS das ferramentas morre e a varredura devolve zero sem erro visivel.
RESOLVERS_FILE=/etc/profanus/egress-resolvers
RESOLVERS_WANT=$( { printf '127.0.0.53\n'; awk '$1 == "nameserver" { sub(/%.*/, "", $2); print $2 }' /etc/resolv.conf 2>/dev/null; } | awk 'NF && !seen[$0]++' )
if [ "$ACTION" = check ]; then
    if [ -r "$RESOLVERS_FILE" ] && [ -n "$(cat "$RESOLVERS_FILE")" ]; then ok "resolvers do cerco ($(tr '\n' ' ' < "$RESOLVERS_FILE"))"; else bad "resolvers do cerco ($RESOLVERS_FILE)"; fi
else
    install -d -m 0755 -o root -g root /etc/profanus
    printf '%s\n' "$RESOLVERS_WANT" > "$TMPX/resolvers.new"
    if [ -r "$RESOLVERS_FILE" ] && cmp -s "$TMPX/resolvers.new" "$RESOLVERS_FILE"; then
        ok "resolvers do cerco (sem mudanca)"
    else
        install -m 0644 -o root -g root "$TMPX/resolvers.new" "$RESOLVERS_FILE" && ok "resolvers do cerco: $(tr '\n' ' ' < "$RESOLVERS_FILE")" || bad "escrever $RESOLVERS_FILE"
    fi
fi

if [ -x /usr/local/sbin/profanus-egress ]; then ok "binario /usr/local/sbin/profanus-egress"
    if [ -f "$D/profanus-egress" ] && cmp -s "$D/profanus-egress" /usr/local/sbin/profanus-egress 2>/dev/null; then ok "binario igual ao do repo"
    elif [ "$ACTION" = check ]; then bad "binario difere do repo"
    else install -m 0755 "$D/profanus-egress" /usr/local/sbin/profanus-egress && ok "binario actualizado a partir do repo"; fi
elif [ "$ACTION" = check ]; then bad "binario /usr/local/sbin/profanus-egress"
else install -m 0755 "$D/profanus-egress" /usr/local/sbin/profanus-egress && ok "binario instalado"; fi

# 5. a regra de sudo sem password para o user do ssh
S=/etc/sudoers.d/profanus-egress
if [ -f "$S" ] && grep -q "^$TOOLS_USER ALL" "$S" && grep -q "^$ENGINE_USER ALL" "$S"; then ok "sudoers ($TOOLS_USER, $ENGINE_USER)"
elif [ "$ACTION" = check ]; then bad "sudoers /etc/sudoers.d/profanus-egress ($TOOLS_USER, $ENGINE_USER)"
else
    { printf 'Defaults!/usr/local/sbin/profanus-egress !requiretty, env_reset\n'
      for u in $(printf '%s\n' "$TOOLS_USER" "$ENGINE_USER" "$SSH_USER" | sort -u); do
          printf '%s ALL=(root) NOPASSWD: /usr/local/sbin/profanus-egress\n' "$u"
      done; } > "$S.tmp"
    if visudo -cf "$S.tmp" >/dev/null 2>&1; then install -m 0440 "$S.tmp" "$S" && ok "sudoers ($TOOLS_USER, $ENGINE_USER)"; else bad "sudoers invalido"; fi
    rm -f "$S.tmp"
fi

# 6. base nft no arranque (default deny para os uids de scan)
if [ -f /etc/nftables.d/profanus.nft ]; then ok "base nft em /etc/nftables.d"
elif [ "$ACTION" = check ]; then bad "base nft /etc/nftables.d/profanus.nft"
else install -d -m 0755 /etc/nftables.d && install -m 0644 "$D/profanus.nft" /etc/nftables.d/profanus.nft && ok "base nft instalada"; fi
if [ -f /etc/systemd/system/profanus-nft.service ]; then ok "profanus-nft.service"
elif [ "$ACTION" = check ]; then bad "profanus-nft.service"
else
    cat > /etc/systemd/system/profanus-nft.service <<'UNIT'
[Unit]
Description=Profanus - base nft do cerco de egress
After=network-pre.target
Before=profanus-worker.service
DefaultDependencies=no

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/nft -f /etc/nftables.d/profanus.nft

[Install]
WantedBy=multi-user.target
UNIT
    sed -i "s|^ExecStart=.*|ExecStart=$NFTBIN -f /etc/nftables.d/profanus.nft|" /etc/systemd/system/profanus-nft.service
    systemctl daemon-reload && systemctl enable --now profanus-nft.service >/dev/null 2>&1 \
        && ok "profanus-nft.service activo" || bad "profanus-nft.service nao arrancou"
fi

# 6a. as regras nft tem de ser sintaticamente validas antes de o motor as usar
if [ -f /etc/nftables.d/profanus.nft ] && [ -n "${NFTBIN:-}" ]; then
    if "$NFTBIN" -c -f /etc/nftables.d/profanus.nft >/dev/null 2>&1; then ok "regras nft validas (nft -c)"; else bad "regras nft invalidas"; fi
fi

# 7. o teste verdadeiro: o motor a entrar pelo cerco
cat > "$D/selftest.sh" <<'SELF'
#!/bin/sh
# Reproduz exactamente o que profanus/tisme.py manda por ssh.
export PATH=$HOME/go/bin:$HOME/.local/bin:/usr/local/bin:$PATH
echo "  quem=$(whoami) home=$HOME"
p=$(command -v subfinder 2>/dev/null || true)
[ -n "$p" ] && echo "  subfinder na PATH do motor: $p" || echo "  FALTA subfinder na PATH do motor ($HOME/go/bin)"
sudo -n /usr/local/sbin/profanus-egress --run selftest --class passive --deny 1.2.3.4 \
     -- env PATH="$PATH" sh -c 'printf "home_cerco=%s tmp_gravavel=%s bin=%s dns=%s\n" "$HOME" "$([ -w "$TMPDIR" ] && echo sim || echo nao)" "$(command -v subfinder)" "$([ -n "$(getent hosts example.com 2>/dev/null)" ] && echo resolve || echo MORTO)" && subfinder -version >/dev/null 2>&1 && [ -n "$(getent hosts example.com 2>/dev/null)" ]'
echo "  rc_do_cerco=$?"
# trafego real dentro do cerco: a classe passive so abre 443, logo 80 tem de ficar fechado
sudo -n /usr/local/sbin/profanus-egress --run selftest2 --class passive --deny 1.2.3.4 \
     -- env PATH="$PATH" timeout 8 openssl s_client -connect 1.1.1.1:443 -brief </dev/null >/dev/null 2>&1 \
     && echo "  tcp/443: abre (certo)" || echo "  tcp/443: fechado (mal)"
sudo -n /usr/local/sbin/profanus-egress --run selftest3 --class passive --deny 1.2.3.4 \
     -- env PATH="$PATH" timeout 5 openssl s_client -connect 1.1.1.1:80 -brief </dev/null >/dev/null 2>&1 \
     && echo "  tcp/80: abre (mal, o cerco deixou passar)" || echo "  tcp/80: fechado (certo)"
SELF
chmod 0755 "$D/selftest.sh" 2>/dev/null || true
if [ "$ACTION" = install ]; then
    echo "  -- teste do cerco, como $ENGINE_USER --"
    sudo -u "$ENGINE_USER" ssh -n -o BatchMode=yes "$HOST" "sh $D/selftest.sh" 2>&1 | sed 's/^/  /'
    echo "  (dns=resolve e rc 0 = cerco a funcionar; dns=MORTO = o cerco nao deixa resolver, ver resolvers() no wrapper; 'sudo: uma senha' = falta o passo 5; 'indisponivel' = falta o passo 4)"
fi

if [ "$FALTAS" -eq 0 ]; then printf '\n== tudo no lugar ==\n'; else printf '\n== %s peca(s) em falta ==\n' "$FALTAS"; fi
REMOTE

ssh -o BatchMode=yes "$HOST" "chmod 0700 '$TMP' '$TMP/payload.sh' 2>/dev/null; chmod 0644 '$TMP/profanus.nft' 2>/dev/null; chmod 0755 '$TMP/profanus-egress' 2>/dev/null; true"

printf '== %s | motor corre como %s | ssh do motor como %s | %s ==\n' \
    "$HOST" "$ENGINE_USER" "$SSH_USER" "$ACTION"

RUN="env HOST='$HOST' ENGINE_USER='$ENGINE_USER' SSH_USER='$SSH_USER' ACTION='$ACTION' TMPX='$TMP' sh '$TMP/payload.sh'"
if [ -n "$SUDO_PASS" ]; then
    # Senha enviada apenas via stdin (nunca interpolada no comando remoto).
    printf '%s\n' "$SUDO_PASS" | ssh -o BatchMode=yes "$HOST" "sudo -S -p '' $RUN"
elif [ "$ACTION" = check ]; then
    # o --check tambem corre como root: le /etc/sudoers.d, o ~/.ssh do motor e chama nft -c;
    # sem root esses checks dao falso negativo (foi o que aconteceu a 08/12/2026).
    ssh -t "$HOST" "sudo $RUN"
else
    ssh -t "$HOST" "sudo $RUN"
fi
