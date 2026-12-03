#!/usr/bin/env bash
# Recria a BD de teste do worker (profanus_worker_test) do zero:
# todas as migrations (app/scripts/migrate.mjs, que também aplica policies.sql) + grants.sql.
#
# Uso (superuser dono das tabelas, ex. profanus na 5433):
#   RECOVER_TEST_ADMIN_BASE=postgres://profanus:<senha>@127.0.0.1:5433 \
#     worker/recover-test-db.sh
#
# Só mexe em profanus_worker_test. Derruba e recria — nunca aponta para a BD de dev.
set -euo pipefail

DB_NAME="profanus_worker_test"
BASE="${RECOVER_TEST_ADMIN_BASE:-}"

if [[ -z "$BASE" ]]; then
  echo "defina RECOVER_TEST_ADMIN_BASE (ex.: postgres://profanus:<senha>@127.0.0.1:5433)" >&2
  exit 2
fi
if [[ "$BASE" == */ ]]; then BASE="${BASE%/}"; fi
if ! command -v psql >/dev/null; then
  echo "psql não encontrado no PATH" >&2
  exit 2
fi

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$HERE/../app"
for f in "$APP/scripts/migrate.mjs" "$APP/db/policies.sql" "$APP/db/grants.sql"; do
  [[ -f "$f" ]] || { echo "ficheiro em falta: $f" >&2; exit 2; }
done
command -v node >/dev/null || { echo "node não encontrado no PATH" >&2; exit 2; }

ADMIN_DB_URL="$BASE/postgres"
TEST_DB_URL="$BASE/$DB_NAME"

echo "-> recriar $DB_NAME"
psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -q -c "DROP DATABASE IF EXISTS $DB_NAME" >/dev/null
psql "$ADMIN_DB_URL" -v ON_ERROR_STOP=1 -q -c "CREATE DATABASE $DB_NAME" >/dev/null

DATABASE_URL="$TEST_DB_URL" node "$APP/scripts/migrate.mjs" | tail -n 3
# grants.sql: o role rls não é dono das tabelas (NOTICEs de 'skipping' são esperados).
psql "$TEST_DB_URL" -v ON_ERROR_STOP=1 -q -f "$APP/db/grants.sql" >/dev/null
echo "ok grants.sql"

policies="$(psql "$TEST_DB_URL" -Atc 'SELECT count(*) FROM pg_policies')"
echo "-> $DB_NAME pronta ($policies policies)"
echo "para os testes: RECOVER_TEST_ADMIN_URL (superuser, $DB_NAME) e RECOVER_TEST_RLS_URL (role rls, $DB_NAME)"
