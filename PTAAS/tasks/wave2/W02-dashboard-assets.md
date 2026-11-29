# W02 — Dashboard e Alvos com dados reais

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS/app`.

## Problema
`app/(app)/dashboard/page.tsx` e `app/(app)/assets/page.tsx` importam `mock.ts`. A BD tem 13 assets e runs reais.
Dashboard mostra números inventados; "Novo alvo" e a verificação de posse não estão ligados à API.

## Possui
`app/(app)/dashboard/**`, `app/(app)/assets/**`, `components/run-live.tsx`.

## Entregas
1. Dashboard Server Component: `getSession()` + `withTenant(orgId)`. Métricas: total de alvos, runs nos últimos
   7 dias, achados abertos, achados `crit`. Run em curso mais recente (state `running`/`pending`) com fases
   (`phases`) e contadores. Mantém o `AsciiRadar` e o `CountUp` (são componentes existentes; não os edites).
2. Alvos: tabela com `assets` + último run + severidade máxima (join/subquery). Estados de posse
   (`verified`/`pending`) com o token TXT quando pendente, botão copiar usando `Button` (não controle nativo).
3. "Novo alvo": `Dialog` existente → `POST /api/assets` com `Idempotency-Key` e o CSRF que a rota exige;
   recarregar lista; erro do envelope → mensagem no campo.
4. Verificação de posse: botão chama `POST /api/assets/[id]/verify`; feedback de sucesso/erro.
5. Estados: vazio (BD sem assets, com CTA), carregando (`Suspense`/skeleton) e erro (mensagem + retry).
6. pt-BR seco; dados técnicos em mono/tabular-nums; nada de cor crua.

## Contrato de leitura
Preferir queries diretas com `withTenant` em Server Components (menos latência que fetch interno). Se usares
`fetch`, usa `headers()` para propagar o cookie e `cache: 'no-store'`.

## Aceitação
- `/dashboard` e `/assets` mostram 13 assets da BD (não números de `mock.ts`) com sessão válida.
- Criar um alvo pelo diálogo aparece na tabela e em `GET /api/assets`.
- Sem sessão não há crash (W01 redireciona; se ainda não existir, degrada com estado de erro).
- `npx tsc --noEmit` limpo; screenshots 1440 e 390 em `/tmp/opencode/shots-w02/`.

## Fora de âmbito
Editar `mock.ts` para remover exports (a landing usa `FINDINGS`), `db/schema.ts`, `components/ui/*`.
