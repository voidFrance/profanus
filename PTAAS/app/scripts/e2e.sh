#!/usr/bin/env bash
# E2E do Profanus: utilizador -> ativo -> motor -> callback assinado -> achados -> auditoria -> UI -> ataques.
# Interlock de posse (ordem do dono, 29/11/2026): o motor so corre com a posse
# do ativo verificada — sem posse, aborta ANTES de criar run/motor. O alvo e de
# laboratorio (.invalid) e o motor corre offline (fixtures, zero rede).
set -uo pipefail
APP="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENG="$(cd "$APP/../engine" && pwd)"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/e2e-XXXXXXXX")"
echo "artefactos: $OUT"
B=http://127.0.0.1:3200
# SECRET de fixture: ler de env; default so fora de producao (veredito Corvo).
if [ "${NODE_ENV:-}" = "production" ] && [ -z "${PROFANUS_E2E_HMAC_SECRET:-}" ]; then
  echo "!! PROFANUS_E2E_HMAC_SECRET obrigatorio com NODE_ENV=production"
  exit 1
fi
SECRET="${PROFANUS_E2E_HMAC_SECRET:-e2e-secret-0123456789abcdef0123456789abcdef}"
env_value() { [ -f "$APP/.env" ] || return 0; sed -n "s/^${1}=//p" "$APP/.env" | head -n 1; }
# Mesma fonte que ci.sh: env > app/.env > fallback do container de dev
# (role rls, NOBYPASSRLS). O fallback e DEV-ONLY: credencial do container local
# do dono, nunca de producao.
DATABASE_URL="${DATABASE_URL:-$(env_value DATABASE_URL)}"
DATABASE_URL="${DATABASE_URL:-postgres://rls:profanus@127.0.0.1:5433/profanus}"
case "$DATABASE_URL" in
  *@127.0.0.1:*|*@localhost:*) : ;;
  *)
    echo "!! DATABASE_URL nao e local (127.0.0.1/localhost) — a recusar reset de rate_limits fora de dev"
    exit 1
    ;;
esac
export DATABASE_URL
export PROFANUS_HMAC_SECRET="$SECRET" PROFANUS_HMAC="$SECRET"
export PROFANUS_HOSTS="127.0.0.1,localhost"
export PROFANUS_DISTDIR=".next-prod"
pass=0; fail=0
chk() { if [ "$2" = "$3" ]; then echo "  PASS  $1  ($2)"; pass=$((pass+1)); else echo "  FAIL  $1  esperado $3, veio $2"; fail=$((fail+1)); fi }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

# Pré-requisito: grants do role rls (app/db/grants.sql), correr como profanus (dono das tabelas).
# PROFANUS_ADMIN_DATABASE_URL: fallback = credencial real do container de dev
# (superuser profanus, BD profanus, porta 5433) — confirmada pelo dono em 29/11/2026.
ADMIN_URL="${PROFANUS_ADMIN_DATABASE_URL:-postgres://profanus:profanus@127.0.0.1:5433/profanus}"
case "$ADMIN_URL" in
  *@127.0.0.1:*|*@localhost:*) : ;;
  *)
    echo "!! ADMIN_URL nao e local (127.0.0.1/localhost) — a recusar grants/delete fora de dev"
    exit 1
    ;;
esac
# Rasto do próprio run: a org criada aqui sai no fim (abort incluído). Por cascata
# saem o utilizador, o ativo, os runs e os achados. Só apaga a org deste run
# (ORG), nunca outras. Também para o servidor de produção da porta 3200.
cleanup_e2e() {
  if [ -n "${ORG:-}" ]; then
    if psql "$ADMIN_URL" -q -c "DELETE FROM orgs WHERE id='$ORG'" >/dev/null 2>&1; then
      echo "limpeza: org $ORG removida (cascata: utilizador, ativo, runs, achados)"
    else
      echo "!! limpeza: nao consegui remover a org $ORG"
    fi
  fi
  fuser -k 3200/tcp >/dev/null 2>&1 || true
}
trap cleanup_e2e EXIT
psql "$ADMIN_URL" -v ON_ERROR_STOP=1 -q -f "$APP/db/grants.sql" || { echo "!! grants.sql falhou (ver mensagem acima)"; exit 1; }
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -c "delete from rate_limits" || { echo "!! reset de rate_limits falhou"; exit 1; }
cd $APP
fuser -k 3200/tcp >/dev/null 2>&1
for i in $(seq 1 30); do ss -ltn 2>/dev/null | grep -q ":3200 " || break; sleep 0.5; done
ss -ltn 2>/dev/null | grep -q ":3200 " && { echo "!! porta 3200 ainda ocupada"; exit 1; }
npx next build > $OUT/build.log 2>&1 || { echo "!! next build falhou — log em $OUT/build.log"; exit 1; }
npx next start -H 127.0.0.1 -p 3200 > $OUT/server.log 2>&1 &
for i in $(seq 1 40); do [ "$(curl -s -o /dev/null -w "%{http_code}" $B/)" = "200" ] && break; sleep 1; done
chk "servidor de producao a responder" "$(curl -s -o /dev/null -w "%{http_code}" $B/)" "200"

EMAIL="e2e$(date +%s)@exemplo.test"
echo "== 1. registo"
curl -s -c $OUT/jar -o $OUT/reg.json -X POST -H 'Content-Type: application/json' -H "Origin: $B" \
  -d "{\"email\":\"$EMAIL\",\"password\":\"E2e-Secret-Passw0rd\",\"orgName\":\"E2E Org\"}" $B/api/auth/register
chk "registo" "$(python3 -c "import json;print('201' if json.load(open('$OUT/reg.json')).get('org',{}).get('id') else 'no-org')")" "201"
ORG=$(python3 -c "import json;print(json.load(open('$OUT/reg.json'))['org']['id'])")
echo "     org=$ORG"

echo "== 2. sessao"
chk "login" "$(code -X POST -H 'Content-Type: application/json' -H "Origin: $B" -d "{\"email\":\"$EMAIL\",\"password\":\"E2e-Secret-Passw0rd\"}" -c $OUT/jar2 $B/api/auth/login)" "200"
chk "session" "$(code -b $OUT/jar2 $B/api/auth/session)" "200"
chk "sem cookie" "$(code $B/api/auth/session)" "401"
chk "cookie forjado" "$(code -H 'Cookie: __Host-sess=AAAA' $B/api/auth/session)" "401"

echo "== 3. ativo + posse"
curl -s -b $OUT/jar2 -o $OUT/asset.json -X POST -H 'Content-Type: application/json' -H "Origin: $B" \
  -d '{"kind":"domain","value":"e2e-lab.invalid"}' $B/api/assets
ASSET=$(python3 -c "import json;d=json.load(open('$OUT/asset.json'));print((d.get('asset') or d).get('id',''))")
echo "     asset=$ASSET  $(python3 -c "import json;d=json.load(open('$OUT/asset.json'));print('token='+str((d.get('asset') or d).get('verifyToken'))[:12]+'...')")"
chk "criar ativo" "$([ -n "$ASSET" ] && echo 201 || echo none)" "201"
chk "verificar posse" "$(code -b $OUT/jar2 -o $OUT/verify.json -X POST -H "Origin: $B" $B/api/assets/$ASSET/verify)" "200"

# Interlock de posse (ordem do dono, 29/11/2026): sem posse verificada, aborta
# ANTES de criar run/motor — o E2E não escaneia ativo sem posse. Nota factual:
# o token de verificação é aleatório por ativo (app/api/assets/route.ts:195) e o
# guarda-SSRF do verify exige IP público, pelo que um alvo .invalid fica
# "pending" por design — neste estado o script termina aqui (a cadeia
# motor->callback->achados com fixtures offline fica a cargo do ci.sh). Um alvo
# com posse verificada (DNS TXT / well-known publicados) segue o fluxo inteiro.
STATE="$(python3 -c "import json;print(json.load(open('$OUT/verify.json')).get('state',''))" 2>/dev/null || echo indefinido)"
[ "$STATE" = "verified" ] || { echo "!! posse nao verificada (state=$STATE) — abortando antes do motor"; exit 1; }

chk "CSRF origem cruzada" "$(code -b $OUT/jar2 -X POST -H 'Content-Type: application/json' -H 'Origin: https://evil.example' -d '{"kind":"domain","value":"x.test"}' $B/api/assets)" "403"

curl -s -b $OUT/jar2 -o $OUT/run.json -X POST -H 'Content-Type: application/json' -H "Origin: $B" \
  -d "{\"assetId\":\"$ASSET\"}" $B/api/runs
APIRUN=$(python3 -c "import json;print(json.load(open('$OUT/run.json')).get('run',{}).get('id',''))")
chk "criar run" "$([ -n \"$APIRUN\" ] && echo 201 || echo none)" "201"

echo "== 4. motor offline (fixtures, zero rede — cli.py:32 faz remote=offline por default)"
( cd $ENG && python3 -m profanus run --offline --asset domain=e2e-lab.invalid --stages e0,e1,e3,e4,e5 --out $OUT/run > $OUT/engine.log 2>&1 )
tail -1 $OUT/engine.log
chk "engine report.md" "$([ -s $OUT/run/report.md ] && echo ok || echo missing)" "ok"

python3 $APP/scripts/e2e-payload.py $OUT/run $ORG "$APIRUN" $OUT/payload.json > $OUT/payload.txt
RUNID=$(awk '{print $1}' $OUT/payload.txt); NFIND=$(awk '{print $2}' $OUT/payload.txt)
echo "     run=$RUNID achados=$NFIND"
TS=$(date +%s)
SIG=$(E2E_SEC="$SECRET" E2E_TS="$TS" python3 -c "import hmac,hashlib,os,sys;print(hmac.new(os.environ['E2E_SEC'].encode(), (os.environ['E2E_TS']+'.').encode()+open(sys.argv[1],'rb').read(), hashlib.sha256).hexdigest())" "$OUT/payload.json")
chk "callback HMAC" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS" -H "x-prof-sig: $SIG" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "200"
TS2=$(date +%s)
SIG2=$(E2E_SEC="$SECRET" E2E_TS="$TS2" python3 -c "import hmac,hashlib,os,sys;print(hmac.new(os.environ['E2E_SEC'].encode(), (os.environ['E2E_TS']+'.').encode()+open(sys.argv[1],'rb').read(), hashlib.sha256).hexdigest())" "$OUT/payload.json")
chk "callback idempotente (assinatura nova)" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS2" -H "x-prof-sig: $SIG2" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "200"
chk "replay do mesmo ts" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS2" -H "x-prof-sig: $SIG2" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"
chk "callback sem assinatura" "$(code -X POST -H 'Content-Type: application/json' --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"
chk "HMAC expirado" "$(E2E_SEC="$SECRET" E2E_TS="$((TS-900))" python3 -c "import hmac,hashlib,os,sys;print(hmac.new(os.environ['E2E_SEC'].encode(), (os.environ['E2E_TS']+'.').encode()+open(sys.argv[1],'rb').read(), hashlib.sha256).hexdigest())" "$OUT/payload.json" > $OUT/oldsig; code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $((TS-900))" -H "x-prof-sig: $(cat $OUT/oldsig)" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"

chk "achados na BD" "$(psql "$DATABASE_URL" -tAc "select count(*) from findings where org_id='$ORG'")" "$NFIND"
chk "um só run" "$(psql "$DATABASE_URL" -tAc "select count(*) from runs where org_id='$ORG'")" "1"
chk "auditoria" "$(node $APP/scripts/e2e-audit.mjs $ORG 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('ok'))")" "True"

echo "== 5. UI"
chk "dashboard" "$(code -b $OUT/jar2 $B/dashboard)" "200"
chk "assets" "$(code -b $OUT/jar2 $B/assets)" "200"
chk "CSP presente" "$(curl -s -D - -o /dev/null $B/dashboard | grep -ci 'content-security-policy')" "1"
chk "sem Server" "$(curl -s -D - -o /dev/null $B/dashboard | grep -ci '^server:')" "0"
chk "sem stack trace" "$(curl -s -X POST -H 'Content-Type: application/json' -H "Origin: $B" -d '{"a":' $B/api/auth/login | grep -ci 'at .*route\|Error:')" "0"

echo "== 6. ataques (o que o E2E prova que falha)"
chk "corpo de 6MB" "$(head -c 6000000 /dev/zero | tr '\0' 'a' | code -X POST -H 'Content-Type: application/json' -H "Origin: $B" --data-binary @- $B/api/auth/register)" "413"
chk "Host estranho" "$(code -H 'Host: evil.com' $B/)" "421"
chk "XSS no ativo" "$(code -b $OUT/jar2 -X POST -H 'Content-Type: application/json' -H "Origin: $B" -d '{"kind":"domain","value":"<img src=x onerror=alert(1)>"}' $B/api/assets)" "400"
RL=0; for i in $(seq 1 30); do c=$(code -H 'User-Agent: GPTBot/1.0' -H 'Origin: http://127.0.0.1:3200' -X POST -H 'Content-Type: application/json' -d '{"email":"x@y.z","password":"nao-existe-1234"}' $B/api/auth/login); [ "$c" = "429" ] && RL=$((RL+1)); done
chk "rate limit dispara" "$([ $RL -gt 0 ] && echo yes || echo no)" "yes"

echo
echo "== RESULTADO: $pass PASS, $fail FAIL"
[ $fail -eq 0 ]
