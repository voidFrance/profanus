#!/usr/bin/env bash
# E2E do Profanus: utilizador -> ativo -> motor -> callback assinado -> achados -> auditoria -> UI -> ataques.
set -uo pipefail
APP=/home/teteu/profanus/PTAAS/app
ENG=/home/teteu/profanus/PTAAS/engine
OUT=/tmp/e2e; rm -rf $OUT; mkdir -p $OUT
B=http://127.0.0.1:3200
SECRET="e2e-secret-0123456789abcdef0123456789abcdef"
export DATABASE_URL="postgres://pf_app:app@127.0.0.1:5433/profanus"
export PROFANUS_HMAC_SECRET="$SECRET" PROFANUS_HMAC="$SECRET"
export PROFANUS_HOSTS="127.0.0.1,localhost"
export PROFANUS_DISTDIR=".next-prod"
pass=0; fail=0
chk() { if [ "$2" = "$3" ]; then echo "  PASS  $1  ($2)"; pass=$((pass+1)); else echo "  FAIL  $1  esperado $3, veio $2"; fail=$((fail+1)); fi }
code() { curl -s -o /dev/null -w '%{http_code}' "$@"; }

PGPASSWORD=rls psql -h 127.0.0.1 -p 5433 -U rls -d profanus -qc "delete from rate_limits" >/dev/null 2>&1
cd $APP
fuser -k 3200/tcp >/dev/null 2>&1
for i in $(seq 1 30); do ss -ltn 2>/dev/null | grep -q ":3200 " || break; sleep 0.5; done
ss -ltn 2>/dev/null | grep -q ":3200 " && { echo "!! porta 3200 ainda ocupada"; exit 1; }
npx next build > $OUT/build.log 2>&1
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
  -d '{"kind":"domain","value":"aqueceai.pro"}' $B/api/assets
ASSET=$(python3 -c "import json;d=json.load(open('$OUT/asset.json'));print((d.get('asset') or d).get('id',''))")
echo "     asset=$ASSET  $(python3 -c "import json;d=json.load(open('$OUT/asset.json'));print('token='+str((d.get('asset') or d).get('verifyToken'))[:12]+'...')")"
chk "criar ativo" "$([ -n "$ASSET" ] && echo 201 || echo none)" "201"
chk "verificar posse" "$(code -b $OUT/jar2 -X POST -H "Origin: $B" $B/api/assets/$ASSET/verify)" "200"
chk "CSRF origem cruzada" "$(code -b $OUT/jar2 -X POST -H 'Content-Type: application/json' -H 'Origin: https://evil.example' -d '{"kind":"domain","value":"x.test"}' $B/api/assets)" "403"

curl -s -b $OUT/jar2 -o $OUT/run.json -X POST -H 'Content-Type: application/json' -H "Origin: $B" \
  -d "{\"assetId\":\"$ASSET\"}" $B/api/runs
APIRUN=$(python3 -c "import json;print(json.load(open('$OUT/run.json')).get('run',{}).get('id',''))")
chk "criar run" "$([ -n \"$APIRUN\" ] && echo 201 || echo none)" "201"

echo "== 4. motor a correr a sério (aqueceai.pro)"
( cd $ENG && python3 -m profanus run --asset domain=aqueceai.pro --stages e0,e1,e3,e4,e5 --out $OUT/run > $OUT/engine.log 2>&1 )
tail -1 $OUT/engine.log
chk "engine report.md" "$([ -s $OUT/run/report.md ] && echo ok || echo missing)" "ok"

python3 $APP/scripts/e2e-payload.py $OUT/run $ORG "$APIRUN" $OUT/payload.json > $OUT/payload.txt
RUNID=$(awk '{print $1}' $OUT/payload.txt); NFIND=$(awk '{print $2}' $OUT/payload.txt)
echo "     run=$RUNID achados=$NFIND"
TS=$(date +%s)
SIG=$(python3 -c "import hmac,hashlib,sys;print(hmac.new(b'$SECRET', ('%s.'%$TS).encode()+open('$OUT/payload.json','rb').read(), hashlib.sha256).hexdigest())")
chk "callback HMAC" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS" -H "x-prof-sig: $SIG" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "200"
TS2=$(date +%s)
SIG2=$(python3 -c "import hmac,hashlib;print(hmac.new(b'$SECRET', ('%s.'%$TS2).encode()+open('$OUT/payload.json','rb').read(), hashlib.sha256).hexdigest())")
chk "callback idempotente (assinatura nova)" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS2" -H "x-prof-sig: $SIG2" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "200"
chk "replay do mesmo ts" "$(code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $TS2" -H "x-prof-sig: $SIG2" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"
chk "callback sem assinatura" "$(code -X POST -H 'Content-Type: application/json' --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"
chk "HMAC expirado" "$(python3 -c "import hmac,hashlib;t=$TS-900;print(hmac.new(b'$SECRET', ('%s.'%t).encode()+open('$OUT/payload.json','rb').read(), hashlib.sha256).hexdigest())" > $OUT/oldsig; code -X POST -H 'Content-Type: application/json' -H "x-prof-ts: $((TS-900))" -H "x-prof-sig: $(cat $OUT/oldsig)" --data-binary @$OUT/payload.json $B/api/internal/run-callback)" "401"

PGB="psql -h 127.0.0.1 -p 5433 -U rls -d profanus"
chk "achados na BD" "$(PGPASSWORD=rls $PGB -tAc "select count(*) from findings where org_id='$ORG'" 2>/dev/null)" "$NFIND"
chk "um só run" "$(PGPASSWORD=rls $PGB -tAc "select count(*) from runs where org_id='$ORG'" 2>/dev/null)" "1"
chk "auditoria" "$(node $APP/scripts/e2e-audit.mjs $ORG 2>/dev/null | python3 -c "import json,sys;print(json.load(sys.stdin).get('ok'))")" "True"

echo "== 5. UI"
chk "dashboard" "$(code -b $OUT/jar2 $B/dashboard)" "200"
chk "assets" "$(code -b $OUT/jar2 $B/assets)" "200"
chk "CSP presente" "$(curl -s -D - -o /dev/null $B/dashboard | grep -ci 'content-security-policy')" "1"
chk "sem Server" "$(curl -s -D - -o /dev/null $B/dashboard | grep -ci '^server:')" "0"
chk "sem stack trace" "$(curl -s -X POST -H 'Content-Type: application/json' -d '{"a":' $B/api/auth/login | grep -ci 'at .*route\|Error:')" "0"

echo "== 6. ataques (o que o E2E prova que falha)"
chk "corpo de 6MB" "$(head -c 6000000 /dev/zero | tr '\0' 'a' | code -X POST -H 'Content-Type: application/json' --data-binary @- $B/api/auth/register)" "413"
chk "Host estranho" "$(code -H 'Host: evil.com' $B/)" "421"
chk "XSS no ativo" "$(code -b $OUT/jar2 -X POST -H 'Content-Type: application/json' -H "Origin: $B" -d '{"kind":"domain","value":"<img src=x onerror=alert(1)>"}' $B/api/assets)" "400"
RL=0; for i in $(seq 1 30); do c=$(code -H 'User-Agent: GPTBot/1.0' -H 'Origin: http://127.0.0.1:3200' -X POST -H 'Content-Type: application/json' -d '{"email":"x@y.z","password":"nao-existe-1234"}' $B/api/auth/login); [ "$c" = "429" ] && RL=$((RL+1)); done
chk "rate limit dispara" "$([ $RL -gt 0 ] && echo yes || echo no)" "yes"

echo
echo "== RESULTADO: $pass PASS, $fail FAIL"
[ $fail -eq 0 ]
