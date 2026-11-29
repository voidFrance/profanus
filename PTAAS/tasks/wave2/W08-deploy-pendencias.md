# W08 — Deploy: fechar as pendências do runbook

Lê `00-contrato.md` e `../../docs/OPERACAO.md` §15 (Pendências — bloco "App").
Repo: `/home/teteu/profanus/PTAAS`.

## Problema
O runbook lista pendências concretas do app que impedem um deploy limpo. Nenhuma foi fechada.

## Possui
`app/app/api/healthz/route.ts`, `app/app/api/ready/route.ts`, `app/.env.example`, `docs/OPERACAO.md`.

## Entregas
1. `GET /api/healthz` — liveness puro (200 `{status:"ok"}`, sem BD, sem cache).
2. `GET /api/ready` — prontidão com `SELECT 1` na BD via `db/client.ts`, timeout 2 s; 200 `{status:"ready",db:"ok"}`
   ou 503 `{status:"not_ready",db:"unreachable"}`. Nunca expõe DSN, host, credenciais nem stack.
3. `.env.example` completo e comentado: `DATABASE_URL`, `PROFANUS_KEY`, `PROFANUS_KEY_PREVIOUS`, `PROFANUS_HMAC`,
   `PROFANUS_BASE_URL`, `PROFANUS_HOSTS`, `PROFANUS_EVIDENCE_DIR`, `PROFANUS_ENGINE_REMOTE`,
   `PROFANUS_WORKER_CONCURRENCY`, `TRUST_PROXY` (ou o nome real que o código lê — confirma em `lib/`), sem valores reais.
4. Alinhar `PROFANUS_BASE_URL` default em `sitemap.ts`/`robots.ts`? **Não** — `sitemap.ts` é da W10. Apenas
   documenta o valor esperado no runbook.
5. `docs/OPERACAO.md`: atualizar §11 (verificação) com `curl /api/healthz` e `/api/ready`, marcar o que fechar,
   e acrescentar secção curta "migrações: `psql -f` é o processo oficial" ou journal drizzle — escolhe e escreve.
6. Confirmar/corrigir a confiança em `X-Real-IP` (`PROFANUS_TRUST_PROXY`): se o código não implementa, documenta
   como pendência com nome do ficheiro e não invente variável.

## Aceitação
- `curl -s -o /dev/null -w '%{http_code}' localhost:3000/api/healthz` → 200; `/api/ready` → 200 com BD de dev
  e 503 ao apontar `DATABASE_URL` para porta fechada (prova com `env DATABASE_URL=... node` ou curl).
- Nenhum segredo em log/resposta.
- `npx tsc --noEmit` limpo.

## Fora de âmbito
systemd, Caddy, nftables, DNS — são do operador; só documentar.
