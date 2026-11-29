# Profanus Design System

Estética **preto obsidiana + vermelho de brasa**: metal, calor, fumo, CRT. Gradientes só com justificação física (luz, calor, metal, fumo), nunca decorativos soltos. Fonte da verdade: [`design/tokens.json`](./tokens.json), exposta via `@theme static` em [`app/globals.css`](../app/globals.css).

## 1. Paleta canónica (tokens, sem excepção)

| token | valor | uso |
|---|---|---|
| `ink` | `#060607` | fundo base |
| `ink-2` | `#0c0a0b` | painéis, tabelas, inputs |
| `ink-3` | `#171011` | elevação, hover |
| `ink-4` | `#201416` | elevação profunda |
| `line` | `#2c1c1c` | bordas 1px |
| `text` | `#ece4e1` | texto primário |
| `text-dim` | `#9c8a86` | texto secundário |
| `ash` | `#c9b8b2` | texto sobre `ember`, metais |
| `ember` | `#e0241f` | **acento primário** (um só acento) |
| `ember-hot` | `#ff7a45` | calor, hover, dados quentes |
| `blood` | `#7a0d16` | profundidade, bordas activas |
| `ok` `warn` `crit` `high` `med` `low` | inalterados | severidade de achados |

`volt` fica como **alias** de `ember` nesta migração (código antigo usa `text-volt`/`bg-volt`); migra para `ember` o que tocares e não deixes `volt` novo.

### Gradientes (definidos como `@utility` em `app/globals.css`, consumidos por todos)

- **`surface-forged`** — metal anodizado preto: `linear-gradient(158deg,#1b1213,#0b0809,#120c0d,#070506)` + specular 1px no topo (`inset 0 1px 0 rgba(255,255,255,.06)`).
- **`surface-heat`** — calor a subir: radial `ember` a 22%→6% ancorado em `50% 115%`.
- **`surface-chrome`** — metal polido para títulos; a ÚNICA utility com `background-clip:text` e `color:transparent`.
- **`surface-plume`** — fumo/volumetria: 2 radiais desalinhados em `ember-hot` a 8–14% com `mix-blend-mode:screen`.
- **`crt`** — scanlines 1px/3px + grão SVG `feTurbulence` a 4% + vinheta radial.
- **`glow-ember`** — bloom **parado** (box-shadow estático; nunca animado, nunca em `transition`).
- **`ring-ember`** — anel de foco (`outline 2px solid ember`, offset 2px).
- **`dialog-in`** — entrada de modal: só `opacity`+`transform`, `dur-3`.

Gradiente só com justificação física (luz, calor, metal, fumo). Proibido gradiente decorativo solto, card branco, roxo SaaS, "gradient blur blob" sem sentido.

### Movimento

Escala: `dur-1` 120ms (micro-estados), `dur-2` 200ms (painéis/tabs), `dur-3` 320ms (modais), `dur-4` 560ms (entradas de secção), `dur-5` 900ms (momentos narrativos). Curvas: `ease-out` `cubic-bezier(.16,1,.3,1)`, `ease-spring` `cubic-bezier(.34,1.56,.64,1)`, `ease-smooth` `cubic-bezier(.4,0,.2,1)`.

Só se anima `transform` e `opacity` — nunca `filter`, `box-shadow` animado, nem propriedades de layout. Em `@media (prefers-reduced-motion: reduce)`, `app/globals.css` zera `--motion-dur-1..5` e durações por omissão: estado final estático, sem loops.

### Arquitectura de tokens (3 camadas)

1. **Camada Primitiva (`design/tokens.json`):** cores, `gradient`, `effect` (`glow-ember`, `ring-ember`), espaço (`1..32`, múltiplos de 4px), tipografia (`mono`/`sans`, escalas `xs..2xl` com `lineHeight` explícito), raios (`none`/`sm`/`md`), sombras, movimento (`dur-1..5`, 4 curvas) e camadas (`z`).
2. **Camada Semântica (`@theme static` + `@utility` em `app/globals.css`):** expõe utilitários Tailwind v4 (`bg-ink-2`, `border-line`, `text-ember`, `text-ash`, `glow-ember`, `surface-forged`, `font-mono`, `rounded-sm`, `ease-out`). Tokens sem utilitário directo usam `var(--token)` (ex.: `z-(--z-modal)`, `duration-(--motion-dur-2)`).
3. **Camada de Componente (`components/ui/`, `components/brand/`):** consome exclusivamente classes e variáveis derivadas de `@theme static`/`@utility`, sem cores cruas.

### Regras de uso e acessibilidade

- **Foco e contraste:** `:focus-visible` global em `2px solid var(--color-ember)` com `outline-offset: 2px`. `text` sobre `ink`/`ink-2` e `ash` sobre `ember` mantêm contraste >= 4.5:1 (WCAG AA).
- **Tipografia:** `font-mono` para dados técnicos, tabelas, badges, rótulos; `font-sans` para prose. Escala com `line-height` acoplado (CLS 0). Números em `tabular-nums`.
- **Copy:** pt-BR, técnica e seca. Sem emojis. Sem exclamações.

## 2. Primitivas (`components/ui/`) e Matriz de Estados

Todas as 7 primitivas mantêm contratos de props estáveis, zero dependências externas de UI e suporte a ref forwarding / semântica WAI-ARIA:

1. **`Button`** (`components/ui/button.tsx`)
   - Variantes: `primary` (gradiente `ember`→`blood`, texto `ash`, borda `blood`; `hover-fine:-translate-y-px` + `hover-fine:glow-ember` estático, `active:translate-y-px`), `outline` (`bg-ink-2`, borda `ember/60` no hover), `ghost` (transparente, hover `bg-ink-3`). Tamanhos: `sm` (`h-8`), `md` (`h-10`).
   - Estados: `default`, `hover-fine`, `active` (anulado quando `disabled`), `focus-visible`, `disabled` (`opacity-50 pointer-events-none`), `loading` (`data-loading="true"`, `aria-busy="true"`, prefixo `[...]`, `opacity-75`).
2. **`Field`** (`components/ui/field.tsx`)
   - `label` (`htmlFor` + `*` em `crit` quando `required`), `input` (`h-10`, `focus-visible:border-ember`; erro em `crit`), `hint` oculto quando há erro, `error` (`role="alert"`). `aria-invalid` e `aria-describedby` compostos com `useId`.
3. **`Toggle`** (`components/ui/toggle.tsx`)
   - `role="switch"`, `aria-checked`, `aria-label`, `data-state`. Trilho `ember/20` com borda `ember` quando ligado; knob anima só `transform` (`translate-x-5`), cor `ember-hot` ligado / `text-dim` desligado. Área de toque expandida (`after:-inset-y-2.5`, 44px verticais).
4. **`Tabs`** (`components/ui/tabs.tsx`)
   - WAI-ARIA completo: `tablist`/`tab`/`tabpanel`, roving `tabIndex`, `ArrowRight/Left/Home/End`, montagem sob demanda. Sublinhado `ember` via pseudo-elemento com `transform:scaleX` (`origin-left`), `after:transition-transform dur-2` — nunca layout.
5. **`Table`, `Thead`, `Tbody`, `Tr`, `Th`, `Td`** (`components/ui/table.tsx`)
   - Wrapper `rounded-sm border border-line bg-ink-2`; tabela densa `font-mono text-xs tabular-nums`. `Thead` sticky com `surface-forged`; hover de linha com sweep `bg-ember/6`. (Nota CSS: para `sticky` fixar num viewport limitado, aplique `max-h-* overflow-y-auto` em `wrapperClassName`.)
6. **`Dialog`** (`components/ui/dialog.tsx`)
   - `role="dialog"`, `aria-modal="true"`, focus trap (`Tab`/`Shift+Tab`), `Escape`/backdrop fecham, bloqueio de scroll, devolução de foco. Painel `surface-forged` com borda `blood`, entrada `dialog-in` (opacity+transform, `dur-3`), backdrop `bg-ink/80 backdrop-blur-sm`. Botão `[ESC]` com `min-h-8 min-w-8` e `hover-fine:text-ember`.
7. **`Badge`** (`components/ui/badge.tsx`)
   - Mapeia `BadgeSeverity` (`crit`, `high`, `med`, `low`, `ok`, `warn`) para borda `/40`, fundo translúcido `/15` e texto semântico — tints calibrados para as superfícies `ink-2`/`surface-forged`. `data-severity`, `shrink-0`, `whitespace-nowrap`.

### Matriz de estados

| primitiva | default | hover-fine | active | focus-visible | disabled | loading | error |
|---|---|---|---|---|---|---|---|
| Button | gradiente ember→blood | `-translate-y-px` + glow parado | `translate-y-px` | outline ember | `opacity-50` | `[...]` + `opacity-75` | — |
| Field | borda `line` | borda `ember/60` | — | borda `ember` | `opacity-50` | — | borda + texto `crit` |
| Toggle | trilho `ink-2` | borda `ember/60` | — | outline ember | `opacity-50` | — | — |
| Tabs | underline `scale-x-0` | texto `text` | — | outline ember | — | — | — |
| Table | linha `ink-2` | sweep `ember/6` | — | — | — | — | — |
| Dialog | `dialog-in` dur-3 | `[ESC]` em `ember` | — | trap | — | — | — |
| Badge | tint `/15` | — | — | — | — | — | — |

## 3. O que nunca fazer

- **Nunca usar cor crua** (`#...`, `rgb(...)`) em componentes — sempre tokens de `design/tokens.json`. (Únicas excepções vivem em `app/globals.css`, dentro dos `@utility` canónicos.)
- **Nunca criar `volt` novo** — `ember` é o único acento; `ember-hot` só como calor (hover, dados quentes, brasa).
- **Nunca aplicar gradiente sem justificação física** (luz, calor, metal, fumo). Zero "gradient blur blob" decorativo.
- **Nunca animar** `filter`, `box-shadow` ou propriedades de layout; apenas `opacity` e `transform`. `glow-ember` é estático por definição.
- **Nunca quebrar contraste AA** (>= 4.5:1) — `ash` sobre `ember`, `text` sobre superfícies `ink`.
- **Nunca aplicar `:hover` sem ponteiro fino** — usa `hover-fine:`.
- **Nunca mudar nomes de tokens/utilities ou quebrar contratos de props** sem migração explícita (os nomes `surface-*`, `glow-ember`, `ring-ember`, `crt`, `dialog-in` são contrato entre agentes).
- **Nunca usar `!important`** — resolve especificidade por composição.
- **Nunca introduzir slop visual**: card branco, roxo SaaS, emojis em UI chrome, múltiplos acentos, bordas fora da escala `none`/`sm`/`md`.

## 4. MCPs & skills usados

### MCPs consultados (prova por decisão)

- **`thinkui` (`find_ui_elements`)**
  - *Toggle-switches* (`PriyanshuGupta28_new-dog-15`, `AnthonyPreite_neat-bat-64`, MIT/Uiverse): ambos animam apenas `background-color`/`transform` com sombras estáticas — provou o trilho `ember/20` com knob em `translate` puro e sombra parada.
  - *Inputs* (`adamgiebl_hot-cat-14`, MIT/Uiverse): foco marcado por transição de `border`/`background`, sem animar `box-shadow` — provou o foco `border-ember` do `Field` em vez de glow animado.
  - *Tabs* (`zanina-yassine_curly-shrimp-52`, MIT/Uiverse): indicador de tab minimalista deslizante — provou o sublinhado via `transform:scaleX` em vez de trocar `border-b` (layout).
- **`magicui` (`searchRegistryItems` + `getRegistryItem`)**
  - `interactive-hover-button` (0 dependências) vs `shine-border`/`border-beam` (dependência `motion`): confirmou que efeitos de brilho animado exigem runtime extra — no Profanus o botão primário usa bloom estático (`glow-ember`) + `transform` em hover, reimplementado em CSS puro com tokens, sem acoplar runtime novo.

### Skills aplicadas

- **`design-system`:** tokens em 3 camadas, matriz de estados, contraste AA, integração Tailwind v4 (`@theme static` + `@utility`).
- **`anti-ui-slop`:** restrição a 1 acento (`ember`), 1 escala de raio, 0 emojis, evidências antes de estilizar.
- **`ui-styling`:** WAI-ARIA intacto durante a repintura (props estáveis, `role="switch"`/`tablist`/`dialog`, focus trap).
