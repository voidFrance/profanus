# W10 — Site público: /precos e /docs (hoje 404)

Lê `00-contrato.md`. Repo: `/home/teteu/profanus/PTAAS/app`.

## Problema
`sitemap.ts` anuncia `/precos` e `/docs` e o footer da landing liga para elas; ambas devolvem 404. É a primeira
coisa que um cliente vê e não existe.

## Possui
`app/precos/**`, `app/docs/**`, `app/sitemap.ts`, `app/robots.ts`.

## Entregas
1. `/precos` — três planos (Essencial / Contínuo / Operado) com: alvos, cadência (semanal/contínua), retenção de
   evidência, artefacto `.md`, resposta ativa. Preço em BRL com nota de que é proposta comercial, não checkout.
   Números vindos de `plans` na BD se existirem; senão constantes tipadas num ficheiro da própria rota.
   CTA para `/#pedido` e para `/docs`.
2. `/docs` — quickstart real: criar conta, registar alvo, provar posse (TXT), pedir varredura, ler achado,
   descarregar `.md`; tabela de variáveis de ambiente públicas; FAQ curta (o que é verificado, o que não é,
   limites de taxa, retenção). Tem de corresponder ao comportamento real — lê `docs/OPERACAO.md` e as rotas.
3. Ambas com a identidade obsidiana/ember, tipografia mono nos dados, foco visível, 390px sem overflow,
   `metadata` (title/description) próprios.
4. `sitemap.ts` e `robots.ts` coerentes com as rotas que existem (nada de 404 no sitemap).

## Aceitação
- `/precos` e `/docs` devolvem 200; `/sitemap.xml` e `/robots.txt` válidos e sem URLs mortas.
- Lighthouse básico no browser: sem erros de consola, sem overflow horizontal a 390.
- `npx tsc --noEmit` limpo.

## Fora de âmbito
Checkout/Pix, blog, i18n EN, /status.
