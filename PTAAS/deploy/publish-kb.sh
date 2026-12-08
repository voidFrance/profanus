#!/bin/bash
# publish-kb.sh — publica profanus-kb/graph.json em /srv/profanus/kb/graph.json
# de forma atomica e idempotente, e garante PROFANUS_KB em /etc/profanus/profanus.env.
#
# Uso:
#   SUDO_PASS=... ./publish-kb.sh [/caminho/para/graph.json]
set -euo pipefail

HOST=${HOST:-tisme}
KB_SRC=${1:-${KB_SRC:-/home/teteu/Projects/profanus-kb/graph.json}}
KB_DST=/srv/profanus/kb/graph.json
ENV_FILE=/etc/profanus/profanus.env
SUDO_PASS=${SUDO_PASS:-}

[ -f "$KB_SRC" ] || { echo "[kb] ERRO: ficheiro nao encontrado: $KB_SRC" >&2; exit 1; }

LOCAL_SHA=$(sha256sum "$KB_SRC" | awk '{print $1}')
LOCAL_BYTES=$(stat -c '%s' "$KB_SRC")
echo "[kb] fonte=$KB_SRC bytes=$LOCAL_BYTES sha256=$LOCAL_SHA"

remote_sudo() {
  if [ -n "$SUDO_PASS" ]; then
    ssh -o BatchMode=yes "$HOST" "printf '%s\n' '$SUDO_PASS' | sudo -S -p '' $*"
  else
    ssh -t "$HOST" "sudo $*"
  fi
}

REMOTE_SHA=$(remote_sudo "sh -c 'if [ -f \"$KB_DST\" ]; then sha256sum \"$KB_DST\" | awk \"{print \\\$1}\"; fi'" | tr -d '\r\n' || true)

if [ "$REMOTE_SHA" = "$LOCAL_SHA" ]; then
  echo "[kb] inalterado no servidor ($KB_DST sha256=$REMOTE_SHA)"
else
  TMP="/tmp/profanus-kb-${LOCAL_SHA:0:12}.json"
  echo "[kb] enviando para $HOST:$TMP..."
  rsync -a --compress "$KB_SRC" "$HOST:$TMP"
  remote_sudo "sh -c '
    set -eu
    install -d -m 0750 -o profanus -g profanus /srv/profanus/kb
    cp -f \"$TMP\" \"${KB_DST}.tmp\"
    chown profanus:profanus \"${KB_DST}.tmp\"
    chmod 0640 \"${KB_DST}.tmp\"
    mv -f \"${KB_DST}.tmp\" \"$KB_DST\"
    rm -f \"$TMP\"
    sha256sum \"$KB_DST\"
  '"
  FINAL_SHA=$(remote_sudo "sh -c 'sha256sum \"$KB_DST\" | awk \"{print \\\$1}\"'" | tr -d '\r\n')
  [ "$FINAL_SHA" = "$LOCAL_SHA" ] || { echo "[kb] ERRO: sha256 divergente apos publicacao ($FINAL_SHA != $LOCAL_SHA)" >&2; exit 1; }
  echo "[kb] publicado atomicamente em $KB_DST (sha256=$FINAL_SHA)"
fi

# Garante PROFANUS_KB=/srv/profanus/kb/graph.json em /etc/profanus/profanus.env (com backup)
remote_sudo "sh -c '
  set -eu
  if [ ! -f \"$ENV_FILE\" ]; then
    echo \"[kb] ERRO: $ENV_FILE nao existe\" >&2
    exit 1
  fi
  if grep -qx \"PROFANUS_KB=${KB_DST}\" \"$ENV_FILE\"; then
    echo \"[kb] PROFANUS_KB ja configurado em $ENV_FILE\"
    exit 0
  fi
  BAK=\"${ENV_FILE}.bak.\$(date -u +%Y%m%dT%H%M%SZ)\"
  cp -p \"$ENV_FILE\" \"\$BAK\"
  echo \"[kb] backup criado: \$BAK\"
  TMP_ENV=\"${ENV_FILE}.tmp.\$\$\"
  grep -v \"^PROFANUS_KB=\" \"$ENV_FILE\" > \"\$TMP_ENV\" || true
  printf \"PROFANUS_KB=%s\n\" \"$KB_DST\" >> \"\$TMP_ENV\"
  chmod --reference=\"$ENV_FILE\" \"\$TMP_ENV\"
  chown --reference=\"$ENV_FILE\" \"\$TMP_ENV\"
  mv -f \"\$TMP_ENV\" \"$ENV_FILE\"
  echo \"[kb] PROFANUS_KB=$KB_DST gravado em $ENV_FILE\"
'"
