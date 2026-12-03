#!/usr/bin/env bash
# Postgres descartável para migrações e testes: imagem local fixada, dados em tmpfs,
# porta só em 127.0.0.1 (aleatória). NUNCA toca na BD de dev nem no .env.
#
#   eval "$(scripts/ephemeral-pg.sh)"     # exporta DATABASE_URL e RLS_DATABASE_URL
#   ... trabalho ...
#   docker rm -f <nome>                   # o comando exato vem no stderr e em PG_STOP_CMD
set -euo pipefail

IMAGE="${EPHEMERAL_PG_IMAGE:-ce8115080264}"
NAME="profanus-ephemeral-pg-$$-$(date +%s)"
PASS="ephemeral-$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"

command -v docker >/dev/null || { echo "docker não encontrado no PATH" >&2; exit 2; }
docker image inspect "$IMAGE" >/dev/null 2>&1 \
  || { echo "imagem local $IMAGE inexistente (sem pull: sem rede)" >&2; exit 2; }

docker run -d --rm --name "$NAME" \
  -e POSTGRES_USER=profanus -e POSTGRES_PASSWORD="$PASS" -e POSTGRES_DB=profanus \
  --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -p 127.0.0.1::5432 "$IMAGE" >/dev/null

stop() { docker rm -f "$NAME" >/dev/null 2>&1 || true; }

ready=0
for _ in $(seq 1 60); do
  # o entrypoint reinicia o servidor após o init: exige duas respostas seguidas
  if docker exec "$NAME" pg_isready -U profanus -d profanus -h 127.0.0.1 >/dev/null 2>&1 \
     && docker exec "$NAME" psql -U profanus -d profanus -h 127.0.0.1 -Atc 'select 1' >/dev/null 2>&1; then
    ready=$((ready + 1)); [ "$ready" -ge 2 ] && break
  else
    ready=0
  fi
  sleep 0.5
done
if [ "$ready" -lt 2 ]; then
  echo "postgres não ficou pronto" >&2; docker logs "$NAME" 2>&1 | tail -n 5 >&2; stop; exit 1
fi

PORT="$(docker port "$NAME" 5432/tcp | head -n 1 | sed 's/.*://')"

# role `rls` como no contentor de dev (LOGIN NOBYPASSRLS, não-dona das tabelas).
docker exec "$NAME" psql -U profanus -d profanus -h 127.0.0.1 -v ON_ERROR_STOP=1 -q \
  -c "CREATE ROLE rls LOGIN NOBYPASSRLS PASSWORD '$PASS'" >/dev/null \
  || { stop; exit 1; }

echo "export DATABASE_URL='postgres://profanus:$PASS@127.0.0.1:$PORT/profanus'"
echo "export RLS_DATABASE_URL='postgres://rls:$PASS@127.0.0.1:$PORT/profanus'"
echo "export PG_CONTAINER='$NAME'"
echo "export PG_STOP_CMD='docker rm -f $NAME'"
echo "parar: docker rm -f $NAME" >&2
