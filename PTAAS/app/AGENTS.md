# PRO-FANUS — FRONTEND: CONTRATO DE EXECUÇÃO

App Next.js 15 (App Router) + React 19 + Tailwind v4 + `motion` (^12) + PostCSS.
Caminho absoluto do repo: `/home/teteu/Projects/profanus/PTAAS/app`. Lê `design/DESIGN.md` e
`design/tokens.json` antes da primeira edição.

Producto: **Profanus**, PTaaS — verificação contínua de superfície, com prova. Console técnico
para quem audita: alvos, runs, achados, evidências.

---

## 1. DIREÇÃO DE ARTE (vinculativa — consolidada 29/11/2026, direção A "terminal-editorial")

Preto obsidiana + carmesim único, com gradientes REALISTAS (metal, calor, fumo, CRT).
Zero genérico: nada de card branco, nada de roxo SaaS, nada de "gradient blur blob" sem sentido.

**Fonte de verdade:** `/home/teteu/Projects/profanus/DESIGN.md` (v2, raiz do repo) e o espelho
canónico `design/tokens.json` (v2.0). Nenhuma cor, raio, sombra ou duração fora deles.
O que muda de facto no v2: raio 0/2/4/6 (nada acima de 6px), sombras difusas removidas
(só `hairline` 0 0 0 1px e `hard` 4px 4px 0), sem serifa, mono dominante (JetBrains Mono;
Mona Sans só em prosa), e **matriz de estados do v2 §3 como contract de PR** (rest, hover,
pressed, focus, selected, disabled, loading, error, empty — pressed e empty obrigatórios).

Paleta canónica (valores citados de `design/tokens.json`; spec completa no v2 §2):

| token | valor | uso |
|---|---|---|
| `ink` | `#050506` | fundo base (alias de `void-950`) |
| `ink-2` | `#0b0b0e` | painéis, tabelas, inputs (alias de `void-900`) |
| `ink-3` | `#111116` | elevação, hover (alias de `void-850`) |
| `line` | `#23232b` | bordas 1px (alias de `void-700`) |
| `text` | `#f4f3ee` | texto primário (alias de `alabaster-100`) |
| `text-dim` | `#a1a1aa` | secundário (alias de `alabaster-300`; migra de `#9c8a86`) |
| `ember` | `#e0241f` | acento primário (era `volt`) — texto pequeno carmesim usa `ember-text #ff4d61` (v2 §2.1) |
| `ember-hot` | `#ff7a45` | calor, hover, dados quentes |
| `blood` | `#b41612` | profundidade, bordas activas |
| `ash` | `#a1a1aa` | texto de metal, meta (alias de `alabaster-300`; migra de `#c9b8b2` — sobre ember sólido o v2 manda `on-ember #ffffff`) |
| `ok` `warn` `crit` `high` `med` `low` | inalterados | severidade de achados |

`volt` fica como **alias** de `ember` nesta migração (existe `text-volt` em código antigo);
migra para `ember` o que tocares e não deixes `volt` novo.

Gradientes (definidos como `@utility` em `app/globals.css`, consumidos por todos; os stops
canónicos vivem em `design/tokens.json` → `gradient` — NÃO duplicar hex aqui, foi a causa
da deriva; spec no v2 §2.7):
- `surface-forged` — metal anodizado preto + specular 1px no topo.
- `surface-heat` — calor a subir da base (radial em `ember`).
- `surface-chrome` — metal polido para títulos com `background-clip:text`.
- `surface-plume` — fumo/volumetria: 2 radiais desalinhados em `ember-hot` + `mix-blend-mode:screen`.
- `crt` — scanlines + grão SVG `feTurbulence` a 3–5% + vinheta radial.
Gradiente só com justificação física (luz, calor, metal, fumo). Proibido gradiente decorativo solto.

Movimento: só `transform` e `opacity` (nunca `filter`, `box-shadow` animado, nem layout).
Escala e curvas citadas de `design/tokens.json` → `motion`: `dur-1` 120ms, `dur-2` 200ms,
`dur-3` 320ms, `dur-4` 560ms, `dur-5` 900ms; `ease-out` `cubic-bezier(.23,1,.32,1)`,
`ease-spring` `cubic-bezier(.34,1.56,.64,1)` (só micro-interacções ≤ dur-3).
Tudo respeita `prefers-reduced-motion: reduce` (estado final estático, sem loops).

Copy em pt-BR, técnica e seca. Sem emojis. Sem exclamações. Números em `tabular-nums`.

## 2. HERO ASCII REACTIVO AO HOVER (peça central)

`components/ascii-field.tsx` — campo ASCII em canvas que reage ao ponteiro:
- grelha de células ~7×10px, rampa `" .:-=+*#%@"`, DPR-aware;
- luminância base de um campo (esfera/anéis);
- o ponteiro injecta energia com queda `1/r^1.6` num raio ~120px; a energia decai com
  constante ~0.25s; células quentes sobem na rampa, ganham croma `ember-hot` e deslocam o
  glifo na direcção do gradiente (glifos direccionais `| / - \ _`);
- clique = burst; sair = decaimento suave; teclado (setas) move o atractor; foco visível;
- `prefers-reduced-motion`: frame estático, ponteiro inerte;
- pausa fora do viewport (`IntersectionObserver`); zero alocação por frame; alvo p95 < 1.2ms.
O dashboard já não usa ASCII: o mapa de superfície é WebGL (`app/(app)/dashboard/_components/surface-map-scene.tsx`, ver DESIGN.md §6.8).

## 3. POSSE DE FICHEIROS (não tocar no que não é teu)

| terminal | ficheiros |
|---|---|
| `tokens` | `design/*`, `app/globals.css`, `components/ui/*` |
| `landing` | `app/page.tsx`, `app/layout.tsx`, `components/landing/*` |
| `ascii` | `components/ascii-field.tsx` |
| `webgl` | `components/webgl/*`, `components/landing/proof-stack-3d.tsx`, `app/(app)/dashboard/_components/surface-map-*.tsx` |
| `motion` | `components/fx/*`, `app/(app)/dashboard/page.tsx`, `app/(app)/assets/page.tsx`, `app/(app)/runs/[id]/page.tsx`, `app/(app)/findings/[id]/page.tsx`, `app/(app)/layout.tsx` |
| `qa` | `tests/*`, `QA.md` (e correções mínimas, avisadas) |
| `findings` (CHEFAO) | `app/(app)/findings/_components/*`, `app/(app)/findings/(lista)/*`, `app/(app)/findings/error.tsx` |
| `runs` (CHEFAO) | `app/(app)/runs/_components/*`, `app/(app)/runs/(lista)/*`, `app/(app)/runs/error.tsx` |

Notas de posse (findings/runs): `findings/[id]` e `runs/[id]` seguem com `motion` (Pixel); `runs/_components/live-refresh.tsx` é do `runs`, mas a lógica de dados não muda sem aprovação do CHEFAO. `app/(app)/_components/table.tsx`, `console-states.tsx` e `components/ui/*` não são desta lane: consome-se, não se edita.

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

Ao terminar, `maestri ask "CHEFAO" "..."` com: ficheiros criados/alterados (caminhos),
decisões de design e porquê, MCPs e skills usados com a prova que deram, o que ficou por fazer,
e o comando exacto para verificar. Uma mensagem, sem markdown pesado.
