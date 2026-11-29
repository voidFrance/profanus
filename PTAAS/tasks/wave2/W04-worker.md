# W04 — Worker de execução: fila → engine → callback

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS`.

## Problema
`POST /api/runs` grava `state='pending'` e o run fica pendurado para sempre. O motor sabe correr
(`python3 -m profanus run --asset domain=x --stages e0,...,e5 --out DIR [--remote tisme]`) mas nada o invoca.
O callback autenticado já existe: `POST /api/internal/run-callback` (HMAC com `PROFANUS_HMAC` + timestamp).

## Possui
`worker/**`, `deploy/profanus-worker.service`.

## Entregas
1. `worker/index.mjs` (Node >= 20, sem dependências novas):
   - Loop com `SELECT ... FROM runs WHERE state='pending' ORDER BY started_at FOR UPDATE SKIP LOCKED LIMIT 1`
     numa transação curta que marca `state='running'` e `started_at=now()`.
   - Executa o motor com `spawn` (sem shell), `--remote` vindo de `PROFANUS_ENGINE_REMOTE` (default `offline`),
     `--out` em `PROFANUS_EVIDENCE_DIR/<run_id>`, timeout global configurável, stdout/stderr para log JSON.
   - Lê `run.json` + `evidence.json` do diretório e envia para o callback: `run_id`, `state`, `phases`
     (nome/estado/segundos/contadores), `findings` (título, severidade, cwe/cve, endpoint, confiança, evidence_path,
     sha256) e `coverage`. Assinatura HMAC e timestamp conforme a rota exige (lê-a antes de implementar).
   - Falha do motor → `state='error'` + callback com `errors`; nunca deixa o run preso. Retry com backoff para
     falhas de rede do callback (máx 5, exponencial com jitter).
   - Concorrência configurável (`PROFANUS_WORKER_CONCURRENCY`, default 2), `SIGTERM` gracioso, log JSON por linha.
   - `--once` para CI/teste.
2. `deploy/profanus-worker.service` (systemd, `ProtectSystem=strict`, usuário `profanus`, restart on-failure,
   `ReadWritePaths` para evidências).
3. Script `worker/README.md` com variáveis e como provar o fluxo.

## Verificação obrigatória (prova de ponta a ponta)
- Com a BD de dev (`.env` já tem `DATABASE_URL`), inserir um run `pending` por SQL, correr
  `node worker/index.mjs --once` com `PROFANUS_ENGINE_REMOTE=offline`, e mostrar no relatório: run passou a
  `done`, `phases` preenchidas, `findings` inseridos com `evidence_path` que existe em disco.
- Provar idempotência: correr `--once` outra vez não duplica achados.
- Provar falha: `state` inexistente/asset inválido → run `error`, worker continua vivo.

## Fora de âmbito
Alterar `db/schema.ts` (W03 mexe; usa SQL), alterar a rota de callback (lê e obedece), UI.
