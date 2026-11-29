#!/bin/bash
# lança os 6 agentes agy com modelo Carbon no effort low
T=/home/teteu/profanus/PTAAS/tasks
L=/home/teteu/profanus/PTAAS/logs
M="--model gemini-4-carbon-low --effort low --dangerously-skip-permissions"

cd /home/teteu/profanus/PTAAS/engine || exit 1
for pair in A-e0-recon:A B-e1-surface:B C-e2-cve:C D-e3-classes:D E-e4-e5-confirm-report:E; do
  f=${pair%%:*}; n=${pair##*:}
  [ -s "$L/$n.log" ] && continue
  nohup setsid agy -p "$(cat $T/$f.md)" $M --add-dir /home/teteu/profanus/PTAAS \
    > "$L/$n.log" 2>&1 < /dev/null &
  echo "started $n pid=$!"
done

cd /home/teteu/boca-front/UI/work || exit 1
nohup setsid agy -p "$(cat $T/F-hero-v4.md)" $M --add-dir /home/teteu/boca-front \
  > "$L/F.log" 2>&1 < /dev/null &
echo "started F pid=$!"
