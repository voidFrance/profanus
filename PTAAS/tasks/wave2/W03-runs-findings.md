# W03 — Runs e Achados: schema, API e telas

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS/app`.

## Problema
`/runs` e `/findings` devolvem 404 (só existem os detalhes), os detalhes leem `mock.ts`, e a tabela `findings`
não guarda o que o ecrã precisa mostrar (descrição, impacto, correção, request/response). Não há endpoints de
lista nem de detalhe.

## Possui
`app/(app)/runs/**`, `app/(app)/findings/**`, `app/api/findings/**`, `app/api/runs/[id]/route.ts`,
`lib/queries/**`, e (excecionalmente nesta wave) `db/schema.ts` + `db/migrations/**`.

## Entregas
1. **Schema:** migração `0003_finding_detail.sql` (idempotente, `ADD COLUMN IF NOT EXISTS`) acrescentando a
   `findings`: `description text`, `impact text`, `remediation text`, `detail jsonb NOT NULL DEFAULT '{}'`.
   Atualiza `db/schema.ts`. Não toques em RLS (é por tabela) nem nas outras tabelas.
2. **API leitura** (com `requireRequestAuth`, rate limit e `no-store`, seguindo o padrão de `api/assets/route.ts`):
   - `GET /api/findings?severity=&assetId=&runId=&limit=&cursor=` → `{ findings, nextCursor }` (ordem severidade
     `crit>high>med>low`, depois data desc; limite máx 100, default 50).
   - `GET /api/findings/[id]` → `{ finding, asset, run, evidence: [{path,sha256,bytes,mime}] }`; 404 fora da org.
   - `GET /api/runs/[id]` → `{ run, asset, phases, findingsCount }`.
3. **Telas:**
   - `/runs` lista (estado, alvo, início, duração, achados) com filtros por estado.
   - `/runs/[id]` timeline das fases E0–E5 (estado, duração, contadores), cobertura e achados do run.
   - `/findings` lista com filtros de severidade e alvo, contadores por severidade.
   - `/findings/[id]` detalhe: título, severidade, CWE/CVE, endpoint, confiança, descrição, impacto, correção,
     evidência (request/response de `detail`, hash SHA-256), link para o run.
4. **Estados** vazios/carregando/erro em todas; 390px sem overflow (tabelas com scroll horizontal).
5. **Seed de demonstração** (script `app/scripts/seed-demo.ts`, executável com `npx tsx`? não há tsx — usa
   `node --experimental-strip-types` ou `psql`): cria 1 org, 2 users, 3 assets, 4 runs e 8 achados realistas de
   pt-BR para o conselho testar. Idempotente. Documenta o comando no relatório.

## Aceitação
- `curl` com cookie de sessão: `/api/findings` 200 com envelope, `/api/findings/<id>` 200, `/api/runs/<id>` 200;
  sem cookie 401; id de outra org 404 (RLS).
- `/runs`, `/findings`, detalhes 200 no browser com dados do seed.
- `npx tsc --noEmit` limpo; testes existentes verdes; screenshots 1440/390.

## Fora de âmbito
Relatório `.md` (W07), worker de execução (W04), dashboard/assets (W02).
