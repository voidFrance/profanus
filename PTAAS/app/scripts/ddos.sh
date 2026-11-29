#!/usr/bin/env bash
# ddos.sh — carga controlada contra o app; mede status, p50/p95/max e RSS.
# uso: N=40 ./scripts/ddos.sh antes|depois
set -u
exec python3 "$(dirname "$0")/loadgen.py" "${1:-run}"
