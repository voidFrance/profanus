#!/usr/bin/env bash
# Profanus — backup consistente da base + configuração. Não precisa de root se
# DATABASE_URL e os caminhos forem legíveis; para /etc usar sudo (ver OPERACAO.md).
#
#   PROFANUS_BACKUP_DIR=/var/backups/profanus scripts/backup.sh
#   RETENTION_DAYS=30 scripts/backup.sh
#
# O dump é custom-format (-Fc), restaurável com pg_restore. O .env contém segredos:
# fica 0600 e o diretório 0700. Copia para fora do host (e cifra em repouso).
set -euo pipefail

: "${DATABASE_URL:?define DATABASE_URL (role com SELECT em todas as tabelas)}"
DEST="${PROFANUS_BACKUP_DIR:-/var/backups/profanus}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
umask 0077
mkdir -p "$DEST"
chmod 0700 "$DEST"

echo "== dump da base"
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-acl --file="$DEST/db-$STAMP.dump"
sha256sum "$DEST/db-$STAMP.dump" > "$DEST/db-$STAMP.dump.sha256"

echo "== configuração (segredos incluídos)"
if [ -r /etc/profanus/profanus.env ]; then
  install -m 0600 /etc/profanus/profanus.env "$DEST/env-$STAMP"
fi
tar -czf "$DEST/etc-$STAMP.tgz" -C / \
  etc/profanus etc/caddy/Caddyfile etc/nftables.conf \
  etc/systemd/system/profanus.service etc/systemd/system/profanus-respond.service \
  2>/dev/null || true

# Certificados/ACME: evita reemissão e rate limits do Let's Encrypt ao restaurar noutro host.
if [ -d /var/lib/caddy ]; then
  tar -czf "$DEST/caddy-data-$STAMP.tgz" -C /var/lib/caddy . 2>/dev/null || true
fi

echo "== retenção ($RETENTION_DAYS dias)"
find "$DEST" -maxdepth 1 -type f -mtime "+$RETENTION_DAYS" -delete

echo "== feito: $DEST"
ls -1sh "$DEST" | tail -10
