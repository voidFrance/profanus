# W09 — QA de ponta a ponta e CI local

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS`.

## Problema
Não há um comando único que prove que o produto está de pé. Existem 14 ficheiros de teste no app e 7 no engine,
mas ninguém corre tudo + build + um fluxo real. Também não há `QA.md` com o estado das telas.

## Possui
`app/tests/**`, `app/scripts/ci.sh`, `PTAAS/QA.md`, `app/package.json` (só `scripts`).

## Entregas
1. `app/scripts/ci.sh` — `set -euo pipefail`, e por esta ordem: `npx tsc --noEmit`; `node --test tests/*.test.ts`
   com `DATABASE_URL` do `.env`; `cd engine && python3 -m pytest -q`; `next build` (único autorizado a buildar);
   smoke HTTP contra `next start` numa porta efémera (3210) ou contra o dev server se existir.
2. `app/tests/e2e.flow.test.ts` — fluxo real via `fetch` com cookie jar: registo → login → criar alvo →
   verificar posse (mock do registo DNS? usa o endpoint e aceita 409) → criar run → worker `--once` →
   `GET /api/runs/:id` `done` → `GET /api/findings` com >=1 → download do `.md`. Se uma peça de outra wave
   ainda não existir, o teste faz `skip` com a razão impressa (não falha em silêncio).
3. `PTAAS/QA.md` — tabela por rota pública e do console: 200/404/401 esperado vs obtido, viewport 1440 e 390,
   erros de consola, e uma linha de veredicto por ecrã. Inclui secção "reduced motion" e "teclado".
4. Rever os testes existentes: falha intermitente ou teste que não morde → anota em `QA.md` (não reescrevas
   testes de outras waves).

## Aceitação
`bash app/scripts/ci.sh` verde (ou com skips justificados e impressos) numa máquina limpa de processos node;
`QA.md` preenchido com dados reais, sem "TBD".

## Fora de âmbito
Corrigir features (reporta ao dono), alterar rotas, instalar Playwright.
