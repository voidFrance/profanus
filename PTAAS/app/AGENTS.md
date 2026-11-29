# PRO-FANUS — FRONTEND: CONTRATO DE EXECUÇÃO

App Next.js 15 (App Router) + React 19 + Tailwind v4 + `motion` (^12) + PostCSS.
Caminho absoluto do repo: `/home/teteu/profanus/PTAAS/app`. Lê `design/DESIGN.md` e
`design/tokens.json` antes da primeira edição.

Producto: **Profanus**, PTaaS — verificação contínua de superfície, com prova. Console técnico
para quem audita: alvos, runs, achados, evidências.

---

> **Atualização 29/11/2026:** a direção visual vigente é `design/DESIGN.md` v3 (dossiê de prova).
> Onde esta secção 1 divergir dela (serifa, gradientes, movimento em abundância), vale o DESIGN.md.
> Rode `npm run lint:slop` antes de entregar qualquer mudança nas páginas públicas.

## 1. DIREÇÃO DE ARTE (vinculativa, 28/11/2026 — substitui o "volt lima")

Preto obsidiana + vermelho de brasa, com gradientes REALISTAS (metal, calor, fumo, CRT) e
movimento em abundância. Zero genérico: nada de card branco, nada de roxo SaaS, nada de
"gradient blur blob" sem sentido.

Paleta canónica (tokens, sem exceção — nenhuma cor crua em componente):

| token | valor | uso |
|---|---|---|
| `ink` | `#060607` | fundo base |
| `ink-2` | `#0c0a0b` | painéis, tabelas, inputs |
| `ink-3` | `#171011` | elevação, hover |
| `line` | `#2c1c1c` | bordas 1px |
| `text` | `#ece4e1` | texto primário |
| `text-dim` | `#9c8a86` | secundário |
| `ember` | `#e0241f` | acento primário (era `volt`) |
| `ember-hot` | `#ff7a45` | calor, hover, dados quentes |
| `blood` | `#7a0d16` | profundidade, bordas activas |
| `ash` | `#c9b8b2` | texto sobre ember, metais |
| `ok` `warn` `crit` `high` `med` `low` | inalterados | severidade de achados |

`volt` fica como **alias** de `ember` nesta migração (existe `text-volt` em código antigo);
migra para `ember` o que tocares e não deixes `volt` novo.

Gradientes (definidos como `@utility` em `app/globals.css`, consumidos por todos):
- `surface-forged` — metal anodizado preto: `linear-gradient(158deg,#1b1213 0%,#0b0809 38%,#120c0d 62%,#070506 100%)` + specular 1px no topo (`inset 0 1px 0 rgba(255,255,255,.06)`).
- `surface-heat` — calor a subir: `radial-gradient(120% 80% at 50% 115%, rgba(224,36,31,.22), rgba(224,36,31,.06) 45%, transparent 72%)`.
- `surface-chrome` — metal polido para títulos: `linear-gradient(#fff 0%,#d7c9c5 38%,#6e5f5c 52%,#f2eae6 68%,#a99a96 100%)` com `background-clip:text`.
- `surface-plume` — fumo/volumetria: 2 radiais desalinhados em `ember-hot` a 8–14% + `mix-blend-mode:screen`.
- `crt` — scanlines `repeating-linear-gradient(180deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px)` + grão SVG `feTurbulence` a 3–5% + vinheta radial.
Gradiente só com justificação física (luz, calor, metal, fumo). Proibido gradiente decorativo solto.

Movimento: só `transform` e `opacity` (nunca `filter`, `box-shadow` animado, nem layout).
Escala: `dur-1` 120ms, `dur-2` 200ms, `dur-3` 320ms, `dur-4` 560ms, `dur-5` 900ms;
curvas `ease-out` `cubic-bezier(.16,1,.3,1)`, `ease-spring` `cubic-bezier(.34,1.56,.64,1)`.
Tudo respeita `prefers-reduced-motion: reduce` (estado final estático, sem loops).

Copy em pt-BR, técnica e seca. Sem emojis. Sem exclamações. Números em `tabular-nums`.

## 2. HERO ASCII REACTIVO AO HOVER (peça central)

`components/ascii-field.tsx` — campo ASCII em canvas que reage ao ponteiro:
- grelha de células ~7×10px, rampa `" .:-=+*#%@"`, DPR-aware;
- luminância base de um campo (esfera/anéis, como em `ascii-radar.tsx`);
- o ponteiro injecta energia com queda `1/r^1.6` num raio ~120px; a energia decai com
  constante ~0.25s; células quentes sobem na rampa, ganham croma `ember-hot` e deslocam o
  glifo na direcção do gradiente (glifos direccionais `| / - \ _`);
- clique = burst; sair = decaimento suave; teclado (setas) move o atractor; foco visível;
- `prefers-reduced-motion`: frame estático, ponteiro inerte;
- pausa fora do viewport (`IntersectionObserver`); zero alocação por frame; alvo p95 < 1.2ms.
`components/ascii-radar.tsx` continua a existir para o dashboard (mesmo motor, palette nova).

## 3. POSSE DE FICHEIROS (não tocar no que não é teu)

| terminal | ficheiros |
|---|---|
| `tokens` | `design/*`, `app/globals.css`, `components/ui/*` |
| `landing` | `app/page.tsx`, `app/layout.tsx`, `components/landing/*` |
| `ascii` | `components/ascii-field.tsx`, `components/ascii-radar.tsx` |
| `motion` | `components/fx/*`, `app/(app)/dashboard/page.tsx`, `app/(app)/assets/page.tsx`, `app/(app)/runs/[id]/page.tsx`, `app/(app)/findings/[id]/page.tsx`, `app/(app)/layout.tsx` |
| `qa` | `tests/*`, `QA.md` (e correções mínimas, avisadas) |

Todos leem tudo; só o dono escreve. Componente partilhado que precisas e não existe? Cria em
`components/fx/` se for efeito, `components/landing/` se for marketing, e diz no relatório.
Ninguém corre `next build` excepto `qa`; `next dev` só `qa` (porta 3000, `npm run dev`).
Typecheck individual: `npx tsc --noEmit` (rápido, sem servidor).

## 4. MCPs DESTA SESSÃO (dois, mais nada)

- **thinkui** (remoto, `https://thinkui.xyz/mcp`): `find_ui_materials` (design_system, font),
  `find_ui_elements` (código real de componentes por categoria), `find_ui_references` (capturas).
  Usa-o para fundamentar decisões — cada uso vai no relatório com o que provou.
- **magicui** (local, `@magicuidesign/mcp`): `searchRegistryItems`, `getRegistryItem`
  (animações e componentes animados, compatíveis com shadcn). Fonte de referência para
  animações de "uau"; reimplementa em React puro com os nossos tokens, sem acoplar runtime novo.

## 5. SKILLS (carrega com a ferramenta `skill`, id exacto)

Obrigatórias por papel: `tokens` → `design-system`, `anti-ui-slop`, `ui-styling`;
`landing` → `design-taste-frontend`, `frontend-design`, `web-design-guidelines`;
`ascii` → `canvas-design`, `algorithmic-art`, `animation-performance`;
`motion` → `animate`, `improve-animations`, `choreograph`, `find-animation-opportunities`,
`react-bits-gradient-waves`, `transitions-dev`, `vercel-react-view-transitions`;
`qa` → `review-animations`, `animation-performance`, `verification-before-completion`,
`systematic-debugging`, `test-driven-development`.
Mais: `antiwebslop`, `break-ui`, `emil-design-eng`, `gestures`, `learn-taste`, `theme-factory`,
`vercel-react-best-practices`, `pocket-design` quando servirem.

## 6. RELATÓRIO (obrigatório)

Ao terminar, `maestri ask "nodecode" "..."` com: ficheiros criados/alterados (caminhos),
decisões de design e porquê, MCPs e skills usados com a prova que deram, o que ficou por fazer,
e o comando exacto para verificar. Uma mensagem, sem markdown pesado.
