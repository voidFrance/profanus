#!/usr/bin/env bash
# Profanus — vigilância semanal: CVEs dos pacotes, updates pendentes, digests das imagens.
# Corre como utilizador normal; só lê. Instalar como timer systemd (ver docs/OPERACAO.md).
set -uo pipefail
R="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOCK="$R/deploy/images.lock"
NOW=$(mktemp)
trap 'rm -f "$NOW"' EXIT

echo "== arch-audit $(date -Is)"
command -v arch-audit >/dev/null 2>&1 && arch-audit || echo "(arch-audit ausente)"

echo "== pacotes com atualização"
pacman -Qu 2>/dev/null || echo "(nenhum)"

echo "== imagens locais vs deploy/images.lock"
docker images --digests --format '{{.Repository}}:{{.Tag}}={{.Digest}}' 2>/dev/null | sort > "$NOW"
echo "-- no lock mas não locais (pull pendente ou tag removida):"
comm -23 <(sort "$LOCK") "$NOW"
echo "-- locais fora do lock (fixar com digest ou remover):"
comm -13 <(sort "$LOCK") "$NOW"
if diff -q <(sort "$LOCK") "$NOW" >/dev/null 2>&1; then
  echo "(digests iguais)"
else
  echo "(divergência — revisão humana; não atualizar às cegas)"
fi

echo "== containers a correr com tag flutuante (deviam usar @sha256)"
docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | awk '$0 !~ /@sha256/ {print "  "$0}' || true

echo "== npm audit (app, produção)"
( cd "$R/app" && npm audit --omit=dev 2>/dev/null | tail -5 ) || echo "(npm audit indisponível)"
