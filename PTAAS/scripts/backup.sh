#!/usr/bin/env bash
# Profanus — backup consistente da base + configuração + evidências.
#
#   PROFANUS_BACKUP_DIR=/var/backups/profanus scripts/backup.sh
#   RETENTION_DAYS=30 scripts/backup.sh
#
# O dump é custom-format (-Fc), restaurável com pg_restore. O .env contém segredos:
# fica 0600 e o diretório 0700. Copia para fora do host (e cifra em repouso).
# Falha se um artefacto obrigatório faltar: backup incompleto não é sucesso.
set -euo pipefail

: "${DATABASE_URL:?define DATABASE_URL (role com SELECT em todas as tabelas)}"
DEST="${PROFANUS_BACKUP_DIR:-/var/backups/profanus}"
RETENTION_DAYS="${RETENTION_DAYS:-30}"
EVIDENCE_DIR="${PROFANUS_EVIDENCE_DIR:-/var/lib/profanus/evidence}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
umask 0077
mkdir -p "$DEST"
chmod 0700 "$DEST"

echo "== dump da base"
# Evita expor DATABASE_URL (com senha) em /proc/<pid>/cmdline usando PGPASSFILE 0600.
PGPASS_TMP="$(mktemp)"
trap 'rm -f "$PGPASS_TMP"' EXIT
chmod 0600 "$PGPASS_TMP"
PG_URI="$(python3 -c '
import os, sys, urllib.parse
u = urllib.parse.urlsplit(os.environ["DATABASE_URL"])
host = u.hostname or "127.0.0.1"
port = str(u.port or 5432)
db = u.path.lstrip("/") or "profanus"
user = urllib.parse.unquote(u.username or "")
pw = urllib.parse.unquote(u.password or "").replace("\\", "\\\\").replace(":", "\\:")
with open(sys.argv[1], "w", encoding="utf-8") as fh:
    fh.write(f"{host}:{port}:{db}:{user}:{pw}\n")
print(f"postgresql://{urllib.parse.quote(user)}@{host}:{port}/{db}")
' "$PGPASS_TMP")"
PGPASSFILE="$PGPASS_TMP" pg_dump "$PG_URI" --format=custom --no-owner --no-acl --file="$DEST/db-$STAMP.dump"
rm -f "$PGPASS_TMP"
sha256sum "$DEST/db-$STAMP.dump" > "$DEST/db-$STAMP.dump.sha256"

echo "== configuração (segredos incluídos — cifrar antes de copiar fora do host)"
if [ ! -r /etc/profanus/profanus.env ]; then
  echo "ERRO: /etc/profanus/profanus.env ausente" >&2
  exit 1
fi
tar -czf "$DEST/etc-$STAMP.tgz" -C / \
  etc/profanus etc/caddy/Caddyfile etc/nftables.conf \
  etc/systemd/system/profanus.service \
  etc/systemd/system/profanus-respond.service \
  etc/systemd/system/profanus-worker.service \
  etc/systemd/system/profanus-check.service \
  etc/systemd/system/profanus-check.timer
if [ -n "${PROFANUS_BACKUP_AGE_RECIPIENT:-}" ] && command -v age >/dev/null 2>&1; then
  age -r "$PROFANUS_BACKUP_AGE_RECIPIENT" -o "$DEST/etc-$STAMP.tgz.age" "$DEST/etc-$STAMP.tgz"
  rm -f "$DEST/etc-$STAMP.tgz"
fi

echo "== evidências"
if [ ! -d "$EVIDENCE_DIR" ]; then
  echo "ERRO: diretório de evidências ausente: $EVIDENCE_DIR" >&2
  exit 1
fi
tar -czf "$DEST/evidence-$STAMP.tgz" -C "$EVIDENCE_DIR" .

# Certificados/ACME: evita reemissão e rate limits do Let's Encrypt ao restaurar noutro host.
if [ -d /var/lib/caddy ]; then
  tar -czf "$DEST/caddy-data-$STAMP.tgz" -C /var/lib/caddy .
fi

echo "== retenção ($RETENTION_DAYS dias)"
find "$DEST" -maxdepth 1 -type f -mtime "+$RETENTION_DAYS" -delete

echo "== feito: $DEST"
ls -1sh "$DEST" | tail -10