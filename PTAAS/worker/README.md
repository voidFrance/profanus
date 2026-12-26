# Worker de execução (W04)

Fecha o buraco entre `POST /api/runs` (grava `state='pending'`) e o motor:

1. **claim** atómico em Postgres — `SELECT ... FOR UPDATE SKIP LOCKED`, `pending → running`.
2. **motor** — `python3 -m profanus run --asset ... --stages ... --out ... --remote ...` via `spawn`
   (sem shell), timeout global, stdout/stderr em JSON por linha.
3. **callback** — `POST /api/internal/run-callback` assinado com `PROFANUS_HMAC`
   (`x-prof-ts`, `x-prof-sig`), uma chamada por fase + achados na última.
4. **evidência** — `run.json` + `evidence.json` lidos do disco; a tabela `evidence` é
   preenchida de forma idempotente (path + sha256 + bytes), porque o callback atual não
   persiste o `sha256`.

O run nunca fica preso: falha do motor, timeout ou callback esgotado → `state='error'`.
Runs `running` órfãos (worker morto) passam a `error` no arranque após
`PROFANUS_WORKER_STALE_MIN` minutos.

## Requisitos

- Node.js >= 20 (usa `fetch`, `AbortSignal.timeout`, ESM).
- `pg` já instalado em `app/node_modules` (não há dependências novas).
- Python 3 com o pacote `engine/profanus` (corre com `cwd=engine`).
- `DATABASE_URL` e `PROFANUS_HMAC` no ambiente ou em `app/.env`. O worker lê
  `app/.env` **sem sobrepor** variáveis já exportadas (o `EnvironmentFile` do systemd ganha).

## Variáveis

| variável | omissão | descrição |
|---|---|---|
| `DATABASE_URL` | — (obrigatória) | Postgres do Profanus. O role precisa de `SELECT` em `orgs` e acesso por `app.org_id` às tabelas de tenant. Com `BYPASSRLS`/superuser a fila é uma query global; sem isso o worker percorre org a org. |
| `PROFANUS_HMAC` | — (obrigatória) | Segredo HMAC do callback. |
| `PROFANUS_BASE_URL` | `http://127.0.0.1:3000` | Base para derivar o callback. |
| `PROFANUS_CALLBACK_URL` | `${BASE_URL}/api/internal/run-callback` | Só `localhost`/`127.0.0.1`/`::1`; outro host é recusado no arranque. |
| `PROFANUS_WORKER_ENV_FILE` | `<repo>/app/.env` | `.env` alternativo. |
| `PROFANUS_WORKER_CONCURRENCY` | `2` | Runs em paralelo no mesmo processo (1–32). |
| `PROFANUS_WORKER_POLL_MS` | `2000` | Intervalo de polling com fila vazia. |
| `PROFANUS_WORKER_CALLBACK_TIMEOUT_MS` | `10000` | Timeout por tentativa de callback. |
| `PROFANUS_WORKER_SHUTDOWN_GRACE_MS` | `30000` | SIGTERM: espera antes de terminar motores. |
| `PROFANUS_WORKER_STALE_MIN` | `30` | `0` desliga a recuperação de runs `running` órfãos. |
| `PROFANUS_WORKER_ONCE_MAX` | `1000` | Teto de runs por `--once` (evita drenar para sempre). |
| `PROFANUS_ENGINE_TIMEOUT_MS` | `960000` (16 min) | Timeout global do motor. |
| `PROFANUS_ENGINE_REMOTE` | `offline` | `offline`/`fixtures` (sem rede) ou `tisme` (ssh explícito). |
| `PROFANUS_ENGINE_STAGES` | `e0,e1,e2,e3,e3e,e4,e5` | Fases do motor. |
| `PROFANUS_ENGINE_ORCHESTRATOR` | `agent` com LLM em runs `tisme` | `agent`: `glm-5.3-flash-abliterated` (`effort=max`) orquestra as etapas e `deepseek-v4.1-flash-abliterated-fast` executa os subagentes (`e3e`); vazio: pipeline fixo. |
| `PROFANUS_ENGINE_RPS` | `5` | Passado ao motor como `--rps`. |
| `PROFANUS_ENGINE_DIR` | `<repo>/engine` | Diretório do motor. |
| `PROFANUS_PYTHON` | `python3` | Interpretador. |
| `PROFANUS_EVIDENCE_DIR` | `<repo>/ev/runs` | Uma pasta por run: `run.json`, `ev/`, `worker.jsonl`, `worker-summary.json`. |
| `PROFANUS_APP_DIR` | `<repo>/app` | Onde está `node_modules/pg`. |

## Uso

```bash
cd /home/teteu/profanus/PTAAS

# processa a fila pendente e sai (CI/teste)
PROFANUS_EVIDENCE_DIR=/tmp/opencode/profanus-evidence \
PROFANUS_ENGINE_REMOTE=offline \
PROFANUS_WORKER_CONCURRENCY=1 \
node worker/index.mjs --once

# daemon (systemd em produção)
node worker/index.mjs
```

`SIGTERM`/`SIGINT`: para de aceitar runs, espera `SHUTDOWN_GRACE_MS` pelos motores em
curso, termina os que sobrarem e fecha o pool. O systemd usa `TimeoutStopSec=180`.

## Prova de ponta a ponta (BD de dev)

O `.env` de dev aponta para `postgres://rls:rls@127.0.0.1:5433/profanus`.
Nenhum pedido sai de localhost; o motor corre `--remote offline`.

```bash
cd /home/teteu/profanus/PTAAS
export PGURL='postgres://rls:rls@127.0.0.1:5433/profanus'

# 1. run pendente num asset existente
RUN_ID=$(psql "$PGURL" -Atq -c "
  INSERT INTO runs (org_id, asset_id, state)
  SELECT org_id, id, 'pending' FROM assets ORDER BY created_at LIMIT 1
  RETURNING id" | head -1)
echo "$RUN_ID"

# 2. worker
PROFANUS_EVIDENCE_DIR=/tmp/opencode/profanus-evidence \
PROFANUS_ENGINE_REMOTE=offline \
PROFANUS_WORKER_CONCURRENCY=1 \
node worker/index.mjs --once

# 3. estado, fases, achados e prova em disco
psql "$PGURL" -c "SELECT id, state, counters, finished_at FROM runs WHERE id='$RUN_ID'"
psql "$PGURL" -c "SELECT name, state, counters FROM phases WHERE run_id='$RUN_ID' ORDER BY name"
psql "$PGURL" -c "SELECT severity, title, evidence_path FROM findings WHERE run_id='$RUN_ID'"
psql "$PGURL" -c "SELECT count(*) AS evidence_rows FROM evidence WHERE run_id='$RUN_ID'"
psql "$PGURL" -Atc "SELECT evidence_path FROM findings WHERE run_id='$RUN_ID' LIMIT 1" \
  | xargs test -f && echo "evidência existe"

# 4. idempotência: segunda execução não cria achados novos
node worker/index.mjs --once
psql "$PGURL" -Atc "SELECT count(*) FROM findings WHERE run_id='$RUN_ID'"

# 5. falha controlada: asset com kind inválido → run error, worker vivo
BAD_ASSET=$(psql "$PGURL" -Atq -c "
  INSERT INTO assets (org_id, kind, value, verify_token)
  SELECT org_id, 'kind-invalido', 'x', 'w04' FROM orgs ORDER BY created_at LIMIT 1
  RETURNING id" | head -1)
BAD_RUN=$(psql "$PGURL" -Atq -c "
  INSERT INTO runs (org_id, asset_id, state)
  SELECT org_id, '$BAD_ASSET'::uuid, 'pending' FROM assets WHERE id='$BAD_ASSET'::uuid
  RETURNING id" | head -1)
node worker/index.mjs --once; echo "exit=$?"
psql "$PGURL" -c "SELECT id, state, counters FROM runs WHERE id='$BAD_RUN'"
```

O `--once` drena a fila (com `CONCURRENCY` workers) e sai com `0` mesmo quando um run
termina em `error`; erros de configuração/BD saem com `1`/`2`.

## O que vai no callback

Uma chamada por fase do `run.json`, na ordem e0…e5:

```json
{
  "runId": "uuid",
  "orgId": "uuid",
  "stage": "e2",
  "state": "done",
  "counters": { "e2.observations": 3, "e2.candidates": 3, "e2.seconds": 0.01 },
  "findings": [],
  "coverage": { "tested": 6, "skipped": 3, "note": "..." }
}
```

A última chamada leva `findings` (título, severidade, cwe/cve, endpoint, confiança,
`evidencePath`, `sha256`) e os totais (`findings_total`, `errors_total`, …).
O callback atual (`run-callback/route.ts`) grava `coverage`+`phases` e usa `stage` como
chave de idempotência. Limitações respeitadas, não contornadas:

- `sha256` é enviado mas o schema Zod atual não o guarda; o worker grava o manifesto
  em `evidence` (path+sha256+bytes) e em `worker-summary.json`.
- `errors` não existe no schema do callback; vai em `counters.errors*` e no
  `worker-failure.json`/`worker-summary.json`.
- `state` da fase é também o state do run na rota (não há campo separado). A última fase
  decide o estado final; fases intermédias com erro são seguidas pela fase seguinte.

## systemd

```bash
sudo install -m 0644 deploy/profanus-worker.service /etc/systemd/system/profanus-worker.service
sudo systemctl daemon-reload
sudo systemctl enable --now profanus-worker.service
journalctl -u profanus-worker -f
```

O unit usa `User=profanus`, `ProtectSystem=strict`, `ReadWritePaths=/var/lib/profanus-worker`
(evidência), `StateDirectory=profanus-worker` e `Restart=on-failure`. O `EnvironmentFile`
(`/etc/profanus/profanus.env`) deve trazer `DATABASE_URL`, `PROFANUS_HMAC` e
`PROFANUS_BASE_URL=http://127.0.0.1:3100`.
