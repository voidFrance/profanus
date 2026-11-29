#!/bin/bash
# G, I, F em paralelo (carbon low). H e J entram quando G e I acabarem.
T=/home/teteu/profanus/PTAAS/tasks
L=/home/teteu/profanus/PTAAS/logs
A=/home/teteu/profanus/PTAAS/app
M="--model gemini-4-hydrogen-low --effort low --dangerously-skip-permissions"

cd "$A" || exit 1
for pair in G-fe-tokens:G I-be-data-auth:I; do
  f=${pair%%:*}; n=${pair##*:}
  nohup setsid agy -p "$(cat $T/$f.md)" $M --add-dir /home/teteu/profanus/PTAAS \
    > "$L/$n.log" 2>&1 < /dev/null &
  echo "started $n pid=$!"
done

cd /home/teteu/boca-front/UI/work || exit 1
nohup setsid agy -p "$(cat $T/F-hero-v4.md)" $M --add-dir /home/teteu/boca-front \
  > "$L/F.log" 2>&1 < /dev/null &
echo "started F pid=$!"
