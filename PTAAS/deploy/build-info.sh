#!/usr/bin/env bash
# build-info.sh: grava a IDENTIDADE do deploy na arvore copiada.
#
# O deploy da app e uma copia de ficheiros para /srv/profanus/app, nao um
# checkout git: em producao nao ha `git rev-parse` possivel. Sem identidade,
# "bug de codigo" e "deploy atrasado" ficam indistinguiveis — ja aconteceu.
#
# Corre DEPOIS de copiar a arvore e ANTES de reiniciar o servico:
#
#   rsync ... && odd deploy/build-info.sh /srv/profanus/app && systemctl restart profanus-app
#
# O /api/healthz passa a responder:
#   {"status":"ok","build":{"sha":"80dc2ca","at":"2026-12-02T19:20:00Z"}}
set -euo pipefail

DEST=${1:-/srv/profanus/app}
AQUI=$(cd "$(dirname "$0")/.." && pwd)

if ! git -C "$AQUI" rev-parse --git-dir >/dev/null 2>&1; then
  echo "build-info: $AQUI nao e um repositorio git" >&2
  exit 3
fi

SHA=$(git -C "$AQUI" rev-parse --short HEAD)
if [ -n "$(git -C "$AQUI" status --porcelain 2>/dev/null)" ]; then
  SHA="$SHA-sujo"
fi

[ -d "$DEST" ] || { echo "build-info: $DEST nao existe" >&2; exit 3; }

printf '%s\n' "$SHA" > "$DEST/BUILD_SHA"
date -u +%Y-%m-%dT%H:%M:%SZ > "$DEST/BUILD_AT"

printf 'BUILD_SHA=%s\n' "$(cat "$DEST/BUILD_SHA")"
