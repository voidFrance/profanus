# Wave 2 — contrato comum (vale para as 10 tarefas)

Data: 2026-11-28. Repo SEM GIT: `/home/teteu/profanus/PTAAS`.

## 0. Estado de partida (não redescobrir)

- `app/` — Next.js 15 App Router, React 19, TS strict, Tailwind v4. Estética: obsidiana + `ember` (`design/DESIGN.md`).
- `engine/` — Python 3.14, stdlib + pytest. 1.745 LOC, 27 testes verdes. Estágios `e0_recon`, `e1_surface`,
  `e2_cve`, `e3_classes`, `e4_confirm`, `e5_report`. CLI: `python3 -m profanus run --asset domain=x --stages e0,e1 --out DIR [--remote tisme] [--rps 5]`.
- `app/api/*` — 11 rotas reais e endurecidas (CSRF, idempotência, rate limit, RLS, HMAC no callback).
- **Buraco principal:** `POST /api/runs` grava `state='pending'` e nada executa. Não há worker.
- **Segundo buraco:** todas as telas do console (`app/(app)/**`) leem `app/(app)/mock.ts`, não a BD.
- `app/(app)/layout.tsx` não tem guard: `/dashboard` abre sem sessão.
- Rotas públicas do sitemap `/precos` e `/docs` devolvem 404.
- Dev server já corre em `http://localhost:3000` — **ninguém sobe outro, ninguém roda `next build` excepto W09**.

## 1. Ambiente

- `.env` de dev já existe em `app/.env` (porta 5433, container `pf-rls`, role `rls`). **Não reescrevas o `.env`.**
- BD tem dados de teste: 22 orgs, 22 users, 13 assets.
- Não há utilizador com password conhecida — se precisares, cria um via `register` e documenta.
- Nada de rede externa nos testes. Engine: `--remote offline` (fixtures).

## 2. Autenticação (não inventar outra)

- Cookie de sessão: `__Host-sess` (ver `lib/auth.ts`).
- Rotas API: `requireRequestAuth(request, { scope })` → `RequestAuth { orgId, userId, role, ... }`.
- Server Components: `getSession()` de `lib/auth.ts` devolve `{ userId, email, role, orgId, orgName, orgSlug }` ou `null`.
- Multi-tenant: todas as queries passam por `withTenant(orgId, tx => ...)` (`db/client.ts`) — RLS por `app.org_id`.
- CSRF: `requireCsrfForRequest(request)` nas mutações (ver `lib/csrf.ts` e como `register`/`login` fazem).

## 3. Contrato de resposta

- Erro: `{ "code": "unauthorized"|"forbidden"|"bad_request"|"not_found"|"conflict"|"internal", "message": "..." }` via `lib/api-error.ts`.
- Sucesso: objeto nomeado (`{ assets: [...] }`, `{ run: {...} }`) — nunca array cru.
- Datas: ISO 8601 UTC (`2026-11-28T18:00:00.000Z`).
- Sempre `Cache-Control: no-store` em dados de tenant.

## 4. POSSE DE FICHEIROS (violação = trabalho perdido)

| tarefa | possui (escreve) |
|---|---|
| W01 | `app/login/**`, `app/registro/**`, `app/(app)/layout.tsx`, `components/auth/**` |
| W02 | `app/(app)/dashboard/**`, `app/(app)/assets/**`, `components/run-live.tsx` |
| W03 | `app/(app)/runs/**`, `app/(app)/findings/**`, `app/api/findings/**`, `app/api/runs/[id]/route.ts`, `lib/queries/**` |
| W04 | `worker/**`, `deploy/profanus-worker.service` |
| W05 | `engine/tests/test_e3.py`, `engine/fixtures/e3/**` |
| W06 | `engine/profanus/stages/e0_recon.py`, `engine/profanus/stages/e1_surface.py`, `engine/tests/test_e0.py`, `engine/tests/test_e1.py`, `engine/fixtures/e0/**`, `engine/fixtures/e1/**` |
| W07 | `engine/profanus/stages/e5_report.py`, `engine/tests/test_e5.py`, `app/app/api/runs/[id]/report/route.ts` |
| W08 | `app/app/api/healthz/route.ts`, `app/app/api/ready/route.ts`, `app/.env.example`, `docs/OPERACAO.md` |
| W09 | `app/tests/**`, `app/scripts/ci.sh`, `PTAAS/QA.md`, `app/package.json` |
| W10 | `app/app/precos/**`, `app/app/docs/**`, `app/app/sitemap.ts`, `app/app/robots.ts` |

Partilhados que **ninguém** escreve sem o dono: `design/*`, `app/globals.css`, `components/ui/*`,
`components/landing/*`, `components/fx/*`, `app/(app)/mock.ts`, `db/schema.ts`, `lib/auth.ts`,
`middleware.ts` (mudança necessária → pede no relatório, não faças).

## 5. Regras de engenharia

1. Só stdlib + dependências já em `package.json`/`pyproject`. Nada de `npm i` novo.
2. Typecheck individual: `cd app && npx tsc --noEmit`. Engine: `cd engine && python3 -m pytest -q`.
3. Zero cor crua em componentes; só tokens (`bg-ink-2`, `text-ember`, ...).
4. Copy pt-BR seca, sem emoji, sem exclamação. Números `tabular-nums`.
5. Não tocar em alvos de rede. Nenhum agente faz pedido fora de `localhost`.
6. Ficheiro que precisa de mudança e não é teu: descreve no relatório (ficheiro + linha + porquê).
7. Prova antes de dizer "feito": comando + saída no relatório.

## 6. Relatório (obrigatório, ≤ 15 linhas)

Ficheiros criados/alterados · decisões · comandos de verificação com resultado · o que ficou por fazer.
