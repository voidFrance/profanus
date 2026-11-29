#!/bin/bash
# despacha as tarefas para os terminais do Maestri (agy em modo auto, Hydrogen)
export MAESTRI_TERMINAL_ID=08233bd5-e9e4-46b5-99e7-e65108cf3150
T=/home/teteu/profanus/PTAAS/tasks

send() {
  local name="$1" file="$2"
  local txt
  txt=$(cat "$T/$file")
  maestri ask "$name" --raw "$txt"$'\n' >/dev/null 2>&1
  echo "-> $name : $file ($(wc -c < "$T/$file") bytes)"
}

send front1 G-fe-tokens.md
send front3 I-be-data-auth.md
send agy    F-hero-v4.md
