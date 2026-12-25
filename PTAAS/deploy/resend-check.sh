#!/usr/bin/env bash
# resend-check.sh: o dominio de envio do Profanus ja esta verificado no Resend?
#
#   exit 0  verificado (dá para mandar de @profanus.com.br)
#   exit 1  nao verificado / ausente (o reset de senha so entrega ao dono da conta)
#   exit 2  sem chave para perguntar
#
# Escreve o estado em ~/.cache/profanus/resend-domain.txt, que e o que uma
# sessao futura le sem gastar pedido. Uso: resend-check.sh [dominio]
set -uo pipefail

DOM=${1:-profanus.com.br}
K=${RESEND_API_KEY:-}

for f in /etc/profanus/profanus.env "$HOME/Projects/profanus/PTAAS/app/.env"; do
  [ -n "$K" ] && break
  [ -r "$f" ] && K=$(sed -n 's/^RESEND_API_KEY=//p' "$f" | head -1)
done
[ -n "$K" ] || { echo "sem RESEND_API_KEY (nem no ambiente, nem em /etc/profanus/profanus.env)"; exit 2; }

CORPO=$(printf 'Authorization: Bearer %s\n' "$K" | curl -s --max-time 20 -H @- https://api.resend.com/domains)
ESTADO=$(printf '%s' "$CORPO" | python3 -c '
import json, sys
alvo = sys.argv[1]
try:
    d = json.load(sys.stdin)
except Exception:
    print("resposta ilegivel"); raise SystemExit(3)
for x in d.get("data") or []:
    if x.get("name") == alvo:
        print(x.get("status") or "sem-status"); break
else:
    print("ausente")
' "$DOM")

DEST="$HOME/.cache/profanus"
mkdir -p "$DEST" 2>/dev/null || true
printf '%s %s %s\n' "$(date +%Y-%m-%dT%H:%M)" "$DOM" "$ESTADO" > "$DEST/resend-domain.txt"

case "$ESTADO" in
  verified) echo "$DOM: verificado - pode usar MAIL_FROM=Profanus <contato@$DOM>"; exit 0 ;;
  ausente)  echo "$DOM: NAO existe no Resend - adicione e crie os registros SPF/DKIM"; exit 1 ;;
  *)        echo "$DOM: status '$ESTADO' - verifique os registros DNS pendentes"; exit 1 ;;
esac
