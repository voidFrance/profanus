#!/usr/bin/env bash
# W09 — CI local do Profanus: tipos, testes, engine, build, smoke HTTP real e
# gates enterprise (a11y axe-core + performance Lighthouse CI).
#
#   bash app/scripts/ci.sh
#
# Requer Postgres EFÉMERO em 127.0.0.1/localhost com PROFANUS_CI_EPHEMERAL=1 (app/.env), Node 22+ e Python 3. Sem rede externa:
# o engine corre com fixtures (PROFANUS_ENGINE_REMOTE=offline) e o smoke usa
# 127.0.0.1. O servidor de smoke sobe nesta porta e é derrubado no fim.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$APP_DIR/.." && pwd)"
PORT="${PROFANUS_SMOKE_PORT:-3210}"
BASE_URL="http://127.0.0.1:${PORT}"
EVIDENCE_DIR="${PROFANUS_EVIDENCE_DIR:-$REPO_DIR/ev/runs}"
if [[ -n "${PROFANUS_CI_LOG_DIR:-}" ]]; then
  LOG_DIR="$PROFANUS_CI_LOG_DIR"
  mkdir -p -m 0700 "$LOG_DIR"
else
  LOG_DIR="$(mktemp -d "${TMPDIR:-/tmp}/profanus-ci-XXXXXX")"
  chmod 0700 "$LOG_DIR"
fi

UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
SERVER_PID=""
LISTEN_PID=""

log() { printf '\n== %s ==\n' "$1"; }

listener_pid() {
  ss -ltnp "sport = :$PORT" 2>/dev/null \
    | sed -n 's/.*pid=\([0-9][0-9]*\).*/\1/p' | head -n 1
}

cleanup() {
  # `next start` pode deixar o next-server num processo filho; matar só o PID do
  # launcher deixa a porta presa. Mata-se o listener e o launcher.
  for pid in "$LISTEN_PID" "$SERVER_PID"; do
    if [[ -n "$pid" ]] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
  wait "$SERVER_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

env_value() {
  local key="$1"
  [[ -f "$APP_DIR/.env" ]] || return 0
  sed -n "s/^${key}=//p" "$APP_DIR/.env" | head -n 1
}

DATABASE_URL="${DATABASE_URL:-$(env_value DATABASE_URL)}"
PROFANUS_HMAC="${PROFANUS_HMAC:-$(env_value PROFANUS_HMAC)}"
if [[ -z "$DATABASE_URL" ]]; then
  printf 'ERRO: DATABASE_URL ausente (exporta-a ou põe app/.env)\n' >&2
  exit 2
fi
if [[ -z "$PROFANUS_HMAC" ]]; then
  printf 'ERRO: PROFANUS_HMAC ausente (exporta-a ou põe app/.env)\n' >&2
  exit 2
fi
export DATABASE_URL PROFANUS_HMAC
export PROFANUS_SMOKE_PORT="$PORT" PROFANUS_SMOKE_BASE_URL="$BASE_URL"
export PROFANUS_EVIDENCE_DIR="$EVIDENCE_DIR"
export PROFANUS_ENGINE_REMOTE=offline
export PROFANUS_ALLOW_FIXTURE_RUNS=1
mkdir -p "$EVIDENCE_DIR"

echo "repo:   $REPO_DIR"
echo "porta:  $PORT"
echo "evid.:  $EVIDENCE_DIR"
echo "logs:   $LOG_DIR"

# 0. Supply chain ------------------------------------------------------------
log '0/6 supply chain: npm ci, audit de produção e segredos'
( cd "$APP_DIR" && npm ci && npm audit --omit=dev --audit-level=high )
if ! command -v gitleaks >/dev/null 2>&1; then
  echo 'ERRO: gitleaks ausente; instala-o para o gate de segredos' >&2
  exit 2
fi
gitleaks detect --source "$REPO_DIR" --no-git --redact --exit-code 1

# 1. Tipos -------------------------------------------------------------------
log '1/6 tsc --noEmit'
( cd "$APP_DIR" && npx tsc --noEmit ) 2>&1 | tee "$LOG_DIR/1-typecheck.log"

# 2. Testes do app (unitários + integração; o e2e faz skip sem BASE_URL) ------
log '2/6 node --test tests/*.test.ts'
# Os limites de registo/login por IP persistem na BD entre execuções do CI.
# Limpar só essas chaves (tabela de rate limit, não dados de tenant) evita um
# 429 espúrio no teste de registo duplicado; os testes de limite em memória
# continuam a correr contra o seu próprio store.
# O DELETE só corre numa BD efémera: host local E PROFANUS_CI_EPHEMERAL=1.
db_host="${DATABASE_URL#*://}"; db_host="${db_host##*@}"; db_host="${db_host%%[/:?]*}"
if [[ "$db_host" != "127.0.0.1" && "$db_host" != "localhost" ]] \
  || [[ "$DATABASE_URL" == *host=* ]] \
  || [[ "${PROFANUS_CI_EPHEMERAL:-}" != "1" ]]; then
  printf 'ERRO: recuso apagar rate_limits fora de uma BD efémera (host=%s, PROFANUS_CI_EPHEMERAL=%s). Usa 127.0.0.1/localhost e PROFANUS_CI_EPHEMERAL=1.\n' \
    "${db_host:-?}" "${PROFANUS_CI_EPHEMERAL:-}" >&2
  exit 2
fi
if command -v psql >/dev/null 2>&1; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q \
    -c "DELETE FROM rate_limits WHERE key LIKE 'register:%' OR key LIKE 'login:%'" \
    >"$LOG_DIR/2-ratelimit-reset.log" 2>&1 \
    || { echo 'ERRO: não foi possível limpar rate_limits de teste'; cat "$LOG_DIR/2-ratelimit-reset.log"; exit 1; }
else
  echo 'aviso: psql ausente; limites de registo/login podem acumular entre runs'
fi
# O gate de a11y (a11y-gates) fica fora deste passo: precisa do `next start` do
# passo 5 e corre no passo 6.
( cd "$APP_DIR" && NODE_ENV=test node --test $(ls tests/*.test.ts | grep -v 'a11y-gates') ) 2>&1 | tee "$LOG_DIR/2-app-tests.log"

# 3. Testes do engine --------------------------------------------------------
log '3/6 engine unittest'
( cd "$REPO_DIR/engine" && python3 -m unittest discover -s tests -t . ) 2>&1 | tee "$LOG_DIR/3-engine-unittest.log"

# 4. Build de produção -------------------------------------------------------
log '4/6 next build'
( cd "$APP_DIR" && NODE_ENV=production npx next build ) >"$LOG_DIR/4-next-build.log" 2>&1
tail -n 12 "$LOG_DIR/4-next-build.log"

# 5. Smoke HTTP + fluxo real -------------------------------------------------
log '5/6 next start + smoke + e2e'
if ss -ltn "sport = :$PORT" 2>/dev/null | grep -q LISTEN; then
  printf 'ERRO: porta %s ocupada; fecha o processo que a usa\n' "$PORT" >&2
  exit 1
fi

(
  cd "$APP_DIR"
  exec env NODE_ENV=production PROFANUS_EVIDENCE_DIR="$EVIDENCE_DIR" RESEND_API_KEY= \
    node node_modules/next/dist/bin/next start -p "$PORT" -H 127.0.0.1
) >"$LOG_DIR/5-next-start.log" 2>&1 &
SERVER_PID=$!

ready=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 2 -A "$UA" \
    -H 'Accept: application/json' -H 'Accept-Language: pt-BR' \
    -H 'Sec-CH-UA: "Chromium";v="131"' \
    "$BASE_URL/api/healthz" >/dev/null 2>&1; then
    ready=1
    break
  fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo 'ERRO: next start morreu antes do healthz'
    tail -n 40 "$LOG_DIR/5-next-start.log"
    exit 1
  fi
  sleep 0.5
done
if [[ "$ready" -ne 1 ]]; then
  echo 'ERRO: healthz não ficou pronto em 30s'
  tail -n 40 "$LOG_DIR/5-next-start.log"
  exit 1
fi
LISTEN_PID="$(listener_pid || true)"
echo "next start pronto em $BASE_URL (launcher=${SERVER_PID} listener=${LISTEN_PID:-?})"

# 5a. Matriz mínima de rotas. 200 público, 307 console sem sessão, 401 API sem sessão.
http_check() {
  local path="$1" expected="$2" accept="${3:-text/html}"
  local code
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 5 \
    -A "$UA" -H "Accept: $accept" -H 'Accept-Language: pt-BR' \
    -H 'Sec-CH-UA: "Chromium";v="131"' "$BASE_URL$path")"
  if [[ "$code" != "$expected" ]]; then
    printf 'FALHA %-28s esperado %s obtido %s\n' "$path" "$expected" "$code" >&2
    return 1
  fi
  printf 'ok  %-28s %s\n' "$path" "$code"
}

http_check / 200
http_check /precos 200
http_check /docs 200
http_check /login 200
http_check /registro 200
http_check /robots.txt 200
http_check /sitemap.xml 200
http_check /nao-existe 404
http_check /dashboard 307
http_check /assets 307
http_check /runs 307
http_check /findings 307
http_check /api/healthz 200 application/json
http_check /api/ready 200 application/json
http_check /api/assets 401 application/json
http_check /api/runs 401 application/json
http_check /api/findings 401 application/json

redirect_to_login="$(curl -sS -o /dev/null -D - --max-time 5 -A "$UA" \
  -H 'Accept: text/html' -H 'Accept-Language: pt-BR' \
  -H 'Sec-CH-UA: "Chromium";v="131"' "$BASE_URL/dashboard" \
  | tr -d '\r' | awk 'tolower($1)=="location:" {print $2}' | head -n 1)"
if [[ "$redirect_to_login" != "/login" ]]; then
  echo "FALHA /dashboard devia redireccionar para /login (obtido: ${redirect_to_login:-sem Location})" >&2
  exit 1
fi
echo 'ok  /dashboard -> /login'

# 5b. Fluxo real (registo -> ... -> .md). O próprio teste arranca o worker --once.
(
  cd "$APP_DIR"
  BASE_URL="$BASE_URL" E2E_ARTIFACTS_DIR="$LOG_DIR" PROFANUS_EVIDENCE_DIR="$EVIDENCE_DIR" \
    PROFANUS_ENGINE_REMOTE=offline node --test tests/e2e.flow.test.ts
) 2>&1 | tee "$LOG_DIR/5-e2e.log"

# 6. Gates enterprise: acessibilidade (axe-core) e performance (LHCI) --------
# Requer o `next start` do passo 5 no ar. O axe usa o mesmo UA do smoke
# (lib/bots.ts classifica headless como bot). O Lighthouse usa o Chromium do
# sistema via CHROME_PATH (chrome-launcher).
log '6/6 gates: a11y (axe) + performance (LHCI)'
export CHROME_PATH="${CHROME_PATH:-/usr/bin/chromium}"
(
  cd "$APP_DIR"
  GATE_URL="$BASE_URL" node --test tests/a11y-gates.test.ts
) 2>&1 | tee "$LOG_DIR/6-a11y-gate.log"
(
  cd "$APP_DIR"
  npx lhci collect \
    --url="$BASE_URL" --url="$BASE_URL/precos" --url="$BASE_URL/docs" \
    --url="$BASE_URL/login" --url="$BASE_URL/registro" \
    && npx lhci assert
) 2>&1 | tee "$LOG_DIR/6-lhci.log"

# 6c. Screenshots da landing (evidência visual por execução; viewports 1440x900
# e 390x844, página completa, após passe de scroll p/ disparar reveals).
(
  cd "$APP_DIR"
  node scripts/previews.mjs "$BASE_URL" "$LOG_DIR/previews" previews
) 2>&1 | tee "$LOG_DIR/6-previews.log"

echo
echo "CI OK — log completo em $LOG_DIR"
