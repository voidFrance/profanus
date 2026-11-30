# PROFANUS — DESIGN.md v2

> **Fonte de verdade única** para identidade visual, tokens, estados, motion,
> componentes e acessibilidade — da landing ao console. Versão consolidada de
> 29/11/2026 (direção **A — terminal-editorial** aprovada pelo dono).
>
> Substitui e absorve: o manifesto "terminal brutalista" (raiz, v1), o
> "editorial técnico" (`PTAAS/app/design/DESIGN.md`, 28/11) e o esboço
> `DESIGN-V2-ESBOCO.md` (absorvido e removido). O arquivo histórico do ember
> vive em `PTAAS/app/design/DESIGN-EMBER-legado.md`. `PTAAS/app/design/DESIGN.md`
> é agora um ponteiro para este documento.

---

## 1. Identidade: terminal-editorial

O site é uma sessão de terminal viva: monospace dominante, obsidiana quente,
um único accent carmesim, bordas de 1px, scanlines, cursor piscando, saída
real de agente. "Enterprise" é executar essa identidade com rigor de design
system — não transformar o Profanus num SaaS de gradiente roxo.

O que veio do editorial e permanece (rigor, não pele): orçamento de ruído,
uma CTA primária por ecrã, densidade de console, revelação progressiva,
números tabulares. O que veio do terminal e volta a valer: mono dominante,
raio 0–2px, sombra dura, scanlines, cursor, exit codes como linguagem.

Referências de vibe (não copiar): `charm.sh`/charmbracelet (TUI), opencode/crush
(TUI real), `alvo-b.test` (estrutura, não visual), zines técnicas anos 80.

### 1.1 Leis (8)

1. **O terminal é a metáfora única.** Toda UI é output de uma sessão: linhas,
   prompts, exit codes. Sem cards flutuantes genéricos, sem sombra difusa.
2. **Um acento.** Carmesim (`ember`/`blood`) para ação e identidade. Verde,
   âmbar e os tons de severidade são *output semântico* (status, exit codes,
   severidade) — nunca cor de UI.
3. **Borda 1px sempre.** Superfícies separam-se por linha + elevação de fundo.
   Sombra só dura: `4px 4px 0` ou `0 0 0 1px`.
4. **Raio 0 por defeito; 2px máximo** (código/diff); 4px em inputs; 6px em
   dialogs. Nada acima de 6px no sistema inteiro.
5. **Mono dominante.** Sans (Mona Sans variável) só em corpo longo de leitura
   (docs, prosa). Título, dados, tabela, label, botão: mono.
6. **Densidade de console.** A tabela de runs é o coração do app. Escala 4px,
   padding compacto, `tabular-nums` em todo número.
7. **Movimento de terminal.** Digitar, imprimir, piscar. Sem parallax, sem
   float, sem blur em loop. Em loop, só `transform`/`opacity`.
8. **Nada cru.** Zero cor fora de token, zero `!important`, zero estilo não
   documentado aqui.

### 1.2 Orçamento de ruído (absorvido do editorial v2.1 — vinculativo)

1. **Zero códigos internos na cara do utilizador.** `E0…E5`, `CWE`, `CVSS`,
   `run-048`, nomes de gates não aparecem em títulos, eyebrows, chips ou
   tickers — vivem no detalhe do achado e no `.md`. Na UI: "varredura",
   "coleta", "teste", "prova".
   <!-- 29/11/2026: dono confirmou a regra na prática — CWE sai da lista de achados, vive só no detalhe; aplicada pela Onça -->
2. **Uma eyebrow por página, no máximo.**
3. **Máximo 3 elementos por bloco** (título, uma linha de apoio, conteúdo).
4. **Uma CTA primária por ecrã.** Secundária só se há segundo caminho real.
5. **Nav com 2 links + 2 ações.**
6. **Números só quando provam algo.** Sem métricas de vaidade.
7. **Revelação progressiva.** Detalhe técnico atrás de "ver evidência".
8. **Console denso e seco:** cabeçalho = título + uma linha; uma ação por
   linha de tabela; filtros só os que mudam a decisão.

Regra prática: se um elemento não muda a decisão do utilizador nem prova uma
afirmação, sai.

---

## 2. Tokens — arquitetura em 3 camadas

`primitivo` (`void-*`, `alabaster-*`) → `semântico` (`surface-*`, `border-*`,
`text-*`) → `componente`. Componentes nunca leem primitivos diretamente.
Espelho canónico em JSON: `PTAAS/app/design/tokens.json`.

### 2.1 Cor — primitivos

```css
/* superfícies */
--color-void-950: #050506;   /* fundo absoluto */
--color-void-900: #0b0b0e;   /* painéis, cards, tabelas */
--color-void-850: #111116;   /* elevação 1 / hover-fundo */
--color-void-800: #18181f;   /* elevação 2 / interativo */
--color-void-700: #23232b;   /* borda base 1px */
--color-void-600: #353542;   /* borda activa */

/* texto */
--color-alabaster-100: #f4f3ee;  /* primário */
--color-alabaster-300: #a1a1aa;  /* secundário */
--color-alabaster-400: #8e8e98;  /* legendas, mono, meta */
--color-alabaster-500: #4a4845;  /* INVISÍVEL como texto (1.9:1) — só decorativo aria-hidden */

/* acento — carmesim (o único) */
--color-ember:      #e0241f;  /* preenchimento, borda activa (4.3:1 sobre void-950) */
--color-ember-hot:  #ff7a45;  /* calor, dados quentes — NÃO é 2º acento */
--color-blood:      #b41612;  /* profundidade, pressed, bordas de estado activo */
--color-ember-text: #ff4d61;  /* texto carmesim pequeno sobre void (≈6.2:1) */
--color-on-ember:   #ffffff;  /* texto sobre ember sólido */

/* papel — secções editoriais da landing */
--color-paper-100: #f2f0e8;  --color-paper-200: #e5e2d7;
--color-paper-ink: #09090b;  --color-paper-ink-2: #4a4a52;

/* severidade/estado — output semântico, nunca UI */
--color-sev-critical: #ef4444;  --color-sev-high: #ff7a45;
--color-sev-medium:   #f5b83d;  --color-sev-low:   #5cdbd3;
--color-sev-info:     #8e8e98;
--color-state-running:  #f59e0b;  --color-state-verified: #22c55e;
--color-state-queued:   #8e8e98;  --color-state-error:   #ef4444;
--color-diff-add: #22c55e;  --color-diff-del: #ef4444;
```

### 2.2 Cor — semânticos

```css
--color-surface-base: var(--color-void-950);
--color-surface-panel: var(--color-void-900);
--color-surface-elevated: var(--color-void-850);
--color-surface-interactive: var(--color-void-800);
--color-border-hairline: var(--color-void-700);
--color-border-strong: var(--color-void-600);
--color-border-active: color-mix(in srgb, var(--color-ember) 48%, transparent);
--color-text-primary: var(--color-alabaster-100);
--color-text-secondary: var(--color-alabaster-300);
--color-text-meta: var(--color-alabaster-400);
--color-text-accent: var(--color-ember-text);
```

**State layers** (Material 3 adaptado a brasa): hover sobre painel =
`void-850`; hover sobre linha = `void-850/60`; pressed = `void-800`;
selecionado = `ember/10` + borda esquerda 2px `ember`.

### 2.3 Aliases legados (não usar em código novo)

`ink→void-950` · `ink-2→void-900` · `ink-3→void-850` · `ink-4→void-800` ·
`line→void-700` · `text→alabaster-100` · `text-dim→alabaster-300` ·
`ash→alabaster-300` · `volt→ember` · manifest v1: `--red→ember` ·
`--red-hi→ember-hot` · `--ink-dim→alabaster-300` · `--ink-faint→alabaster-500`.

### 2.4 Tipografia

```css
--font-mono: var(--font-jetbrains), ui-monospace, SFMono-Regular, monospace;
--font-sans: var(--font-mona), ui-sans-serif, system-ui, sans-serif; /* só prosa */
```

Sem serifa. (IBM Plex Mono do manifesto v1 não entra — display é JetBrains
Mono weight 700.)

| token | fonte | tamanho/lh | peso | tracking | uso |
|---|---|---|---|---|---|
| `text-display` | mono | clamp(2.75rem, 8vw, 7rem) / 0.95 | 700 | -0.04em | headline hero, uppercase |
| `text-h1` | mono | clamp(1.75rem, 3.2vw, 2.5rem) / 1.1 | 700 | -0.02em | título de página do console |
| `text-h2` | sans | clamp(2rem, 3.6vw, 2.9rem) / 1.06 | 680 | -0.03em | secção da landing (Mona `wdth` 112, via `.type-display`) |
| `text-title` | mono | 16px / 24px | 500 | 0 | título de card, de tabela |
| `text-body` | sans | 15px / 1.65 | 400 | 0 | prosa, docs (único lugar do sans) |
| `text-sm` | mono | 13px / 20px | 400 | 0 | corpo do console |
| `text-xs` | mono | 11px / 16px | 400 | 0.12em | labels, eyebrows, meta (uppercase) |
| `text-mono-data` | mono | 12.25px / 1.75 | 400 | 0 | código, diff, evidência |
| `text-num` | mono | herda | 500 | 0 | TODO número: `tabular-nums`, `zero` 1 |

Regras: label/eyebrow sempre mono 11px uppercase tracking .12–.18em em
`text-meta`, precedidos de quadrado carmesim 6px; `.split-word`/eixos
variáveis (Mona `wdth` 75–125, `wght` 200–900) continuam sendo a voz dos
títulos de landing (`.type-display`, `.type-whisper`).

### 2.5 Espaço

Escala 4px: `4 8 12 16 20 24 32 40 48 64 80 96 128`. `--wrap: 1180px`,
`--gutter: 24px`. Secções de landing: `96px` (mobile) / `120px` (desktop).
Tabela de console: célula `py-2 px-3` (8/12px), linha 36–40px, nunca > 48px.

### 2.6 Forma e elevação

```css
--radius-none: 0px;   /* defeito do sistema */
--radius-sm: 2px;     /* código, diff, chips de severidade */
--radius-md: 4px;     /* inputs */
--radius-lg: 6px;     /* dialogs — máximo absoluto */

--shadow-hairline: 0 0 0 1px var(--color-void-700);   /* elevação por linha */
--shadow-hard: 4px 4px 0 rgb(0 0 0 / 0.6);            /* sombra dura de zine */
--shadow-glow: 0 0 24px -6px color-mix(in srgb, var(--color-ember) 55%, transparent);
```

Sombras difusas (`sm`/`md` com blur) ficam removidas do sistema.

### 2.7 Gradientes — só com justificação física

Definidos como `@utility` em `globals.css` (mantidos da implementação):

- `surface-forged` — metal anodizado + specular 1px (painéis heróicos)
- `surface-heat` — calor a subir da base
- `surface-chrome` — metal polido em títulos (`background-clip: text`)
- `surface-plume` — fumo volumétrico (duas radiais `ember-hot`, `screen`)
- `crt` / `crt-scan` / `crt-noise` / `crt-vignette` — scanlines + grão + vinheta

Proibido: gradiente decorativo sem leitura física (luz, calor, metal, fumo).

### 2.8 Z, breakpoints, densidade

`z-base 0 · sticky 10 · dropdown 20 · modal 50 · toast 60`.
Breakpoints `640 · 768 · 1024 · 1280`. Console < 640px: tabela de runs vira
lista de linhas (cada linha = um registro de terminal, 2 linhas).

---

## 3. Estados de componente — MATRIZ CONTRACT

**Regra de PR (vinculativa):** componente novo ou alterado sem os estados
aplicáveis desta matriz definidos = review bloqueia (`profinite-design-review`,
Gate 3). Estados *pressed* e *empty* são os mais esquecidos — não são opcionais.

Notação: token/técnica. "—" = estado não aplicável à classe.

| classe | rest | hover | pressed | focus | selected | disabled | loading | error | empty |
|---|---|---|---|---|---|---|---|---|---|
| **botão primário** (`command`) | `bg-ember` `text-on-ember` | `bg-blood` + `translateY(-1px)` | `bg-blood` translateY(0) | `outline 2px ember` offset 2 | — | `bg-void-800 text-void-600` not-allowed | spinner braille `⠋⠙⠹⠸⠼⠴⠦⠧` (10fps) + `aria-busy`; reduced-motion: `▌` fixo | — | — |
| **botão linha** (`[ comando ]`) | `border-void-600 text-secondary` | `border-active text-primary bg-void-850` | `bg-void-800` | idem primário | `border-ember text-accent` | idem | idem | — | — |
| **linha de tabela** | transparente | `bg-void-850/60` | `bg-void-800` | ring + marcador de foco na margem | `bg-ember/10` + `border-l-2 border-ember` | — | linha inteira `skeleton` | exit code `✗` + `sev-critical` | `EmptyState` (canónico abaixo) |
| **input** | `bg-void-900 border-void-700` | `border-void-600` | — | `border-ember` + outline | — | opacity .5 | `aria-busy`, caret `▌` carmesim | `border-sev-critical` + msg `aria-describedby` prefixada `✗` | — |
| **badge severidade** | 3 camadas da mesma cor: `bg-sev/12 text-sev border-sev/32` | — | — | — | — | opacity .4 | — | — | — |
| **tab** | `text-meta` | `text-primary` | — | ring | `text-accent` + underline 2px ember + `aria-selected` | — | — | — | — |
| **dialog** | backdrop `void-950/80` + scanline | — | — | focus trap, devolve foco (Base UI) | — | — | content `skeleton` | — | — |
| **card de achado** | `bg-void-900 border-hairline` | `border-active` + título acende | `bg-void-850` | ring | — | — | `skeleton` | severidade colorida | "sem achados" |
| **diff de evidência** | `+` → `diff-add/10`, `-` → `diff-del/10`, gutter `text-meta`, nº linha tabular | hover acende gutter | — | — | linha seleccionada `border-l ember` | — | — | — | "diff vazio: sem mudanças" |
| **toast** | `bg-void-900 border-hairline` + borda esq. 2px (ok verde / erro carmesim) | — | — | dismiss 6s, pausa em hover | — | — | — | — | — |
| **toggle** | `bg-void-800 border-hairline` | `border-strong` | knob desloca (dur-1) | ring | on: knob carmesim + `aria-checked` | opacity .5 | — | — | — |

> **Excepção aprovada (29/11/2026):** a tabela de findings usa *selected* = `bg-void-850/60` +
> marcador de 2px **à direita**, em vez de `bg-ember/10` + `border-l-2 ember` — a barra de
> severidade (3px) ocupa a margem esquerda. Desvio consciente aprovado pelo orquestrador;
> ver §5.1. O resto da matriz aplica na íntegra.

**Empty state canónico** (novo componente `EmptyState`):

```
$ profanus <comando> ↵
» 0 resultados · ajusta o filtro
█
```

Formato de output de terminal: comando executado, resultado, cursor. Nunca
ilustração vazia de SaaS.

**Cursor piscante:** `blink 1s step-end infinite` — **um** por contexto.
Todo loop tem fallback estático com `prefers-reduced-motion`.

---

## 4. Motion (contrato)

```
dur-1 120ms (micro) · dur-2 200ms (tabs/toast) · dur-3 320ms (dialog)
dur-4 560ms (drawer) · dur-5 900ms (entrada) · dur-hover 250ms
ease-out cubic-bezier(.23,1,.32,1) · ease-drawer cubic-bezier(.32,.72,0,1)
ease-spring cubic-bezier(.34,1.56,.64,1) — só em micro-interacções ≤ dur-3
```

Vocabulário canónico por contexto:

| efeito | onde | técnica | limite |
|---|---|---|---|
| typing | hero, empty states, terminal mockup | CSS `steps()` ou rAF; mono = largura estável, zero reflow | loop ≤ 15s; reduced-motion: texto final |
| output linha a linha | terminal mockup | reveal por linha, ~40ms/linha, ease-out | idem |
| blink | cursor | `step-end` 1s | 1 por contexto |
| reveal | secções | `opacity+translateY(26px)` 450ms; variante blur 550ms (blur só na entrada, nunca em loop; aprovado pelo dono em 29/11 — corrige secções em branco na rolagem rápida) | — |
| hover | linhas/botões | `translateY(-1px)` + `border-active` | dur-hover |
| shimmer | skeletons | transform puro | 1.4s |
| esfera/campo ASCII | hero canvas, dashboard | rAF, pausa fora do viewport (IO), zero alocação por frame, p95 < 1.2ms | reduced-motion: frame estático |
| glare sweep | CTA primária | pseudo + `translateX`, 700ms | ponteiro fino apenas |
| scanline sweep | ocasional | 1 pseudo, ~30s, opacity .04 | removível sem quebra |

Proibido em loop: `filter`, `box-shadow`, propriedades de layout, marquee de
conteúdo, parallax, contadores decorativos. `prefers-reduced-motion: reduce`
= estado final estático, sem loops (contract já implementado em
`globals.css`; nunca regredir).

---

## 5. Componentes

### 5.1 App (`PTAAS/app/`) — inventário mapeado ao código

| componente | ficheiro | spec |
|---|---|---|
| **Tabela de runs** (âncora) | `(app)/runs` + `ui/table.tsx` | densa (§2.5), header sticky mono 11px uppercase, status como exit code (`✓ ok`/`● running` braille/`✗ fail`), duração/custo em `text-num`, linha inteira clicável → run. Loading: linha skeleton; empty: `EmptyState` |
| **Timeline de fases** | `runs/_components/phase-timeline.tsx` | mantém-se; node running com halo **carmesim** (era âmbar = colidia com sev-high); labels sem códigos internos (§1.2) |
| **Card de achado** | `(app)/findings` | linha-comando: `severity ▪ titulo` + meta `text-meta`; badge §3; detalhe atrás de "ver evidência" |
| **Tabela de findings** | `findings/_components/findings-table.tsx` | hover/pressed/foco v2 aplicados (2887398); *selected* = desvio aprovado de §3: `bg-void-850/60` + marcador 2px à direita (a barra de severidade 3px ocupa a margem esquerda); chips com `rounded-sm` (2px); **CWE fora da lista — vive no detalhe do achado** (§1.2, confirmado pelo dono 29/11) |
| **Lista de achados** | `(app)/findings/_components/findings-table.tsx` | ≥640px tabela densa (header mono 11px, corpo mono 13px); <640px lista de registros, 2 linhas (§2.8); CWE só na página do achado. Larguras de coluna (px, fixas): severidade 150, alvo 160, endpoint 240, confiança 130, detectado 120; `min-w` tabela 920; `max-w` título 380, alvo 160, endpoint 240, confiança 130. Linha ativa: `aria-current="true"` + outline carmesim 2px |
| **Diff de evidência** | `ui/code-block.tsx` + `findings/[id]` | blocos raio 2px, gutters, cores `diff-add/del`, header `path — line 42` mono 11px |
| **Dashboard** | `(app)/dashboard` + `ascii-radar.tsx` | esfera ASCII como viz de terminal; stats só as que provam, em `text-num` |
| **Nav do console** | `(app)/_components/console-nav.tsx` | prompt-line: `profanus@app ~/runs $` (marca carmesim + `@app` meta), links acendem em hover, `[ logout ]` como comando; sticky, border-bottom 1px |
| **Page header** | `_components/page-header.tsx` | h1 mono + uma linha de apoio; uma eyebrow máx |
| **Atalhos** | `row-keyboard.tsx`, `shortcuts-help.tsx`, `use-console-shortcuts.ts` | manter (diferencial do produto); `kbd` com borda 1px, fundo `void-850` |
| **Botões** | `ui/button.tsx` | variantes: `command` (primário), `line` (outline), `ghost`; alturas 32/40/48; loading = braille |
| **Formulários** | `ui/field.tsx`, `login`, `registro` | label mono 11px uppercase; input mono; erro `✗` com `aria-describedby`; foco carmesim |
| **Base UI kit** | `ui/tabs.tsx`, `ui/dialog.tsx`, `ui/toggle.tsx`, `ui/badge.tsx`, `ui/kbd.tsx`, `ui/view-mode.tsx`, `ui/status-mark.tsx`, `ui/skeleton.tsx` | APIs Base UI intactas; reskin conforme §2/§3; `badge` ganha variante `state` além de `sev` |

**Novos componentes exigidos:** `EmptyState`, `ExitCode`, `PromptLine`
(reutilizável landing+console), `TerminalWindow` (titlebar ASCII + corpo),
`Toast`.

### 5.2 Landing (`components/landing/`, `components/site/`)

- **Hero:** prompt-line `~/profanus $` + headline `text-display` (2 linhas,
  a palavra-força em carmesim com glow) + sub como output (`> …`) + CTAs
  renderizados como comandos clicáveis (`$ curl -fsSL …  [INSTALAR]`).
  Fundo: `TerminalWindow` com output animado (~60% viewport).
- **Janela de terminal** (`TerminalWindow`): titlebar `─` tracejado ou dots
  `[●]`, título `profanus — zsh`, `×` decorativo; corpo com output
  semântico (`$` dim, `✓` verde, erro carmesim); cursor final piscando.
- **Stats:** `cat stats.txt` — grid de linhas `label: value` mono; máximo 3,
  só as que provam (§1.2).
- **Pricing:** tabela como output `profanus models` — header dim, valores
  `text-num`, separadores `│`.
- **Nav da landing:** prompt-line (`profanus@dev:~$ █`) — não pílula
  flutuante; sticky, `border-bottom 1px`.
- **Secção clara opcional** (papel): mantém-se como contraste editorial
  (`paper-100` + `paper-ink`); cards sobre papel continuam escuros.
- **FAQ:** `<details>` com `+` que roda 45°, linha `void-700`.
- Divisores: `───`/`═══` em `alabaster-500` ou arte ASCII inline, sempre
  `aria-hidden`. Box-drawing (`│ ┌ ┐ └ ┘`) e blocks (`█▓▒░`) permitidos.

### 5.3 Texturas

Scanlines (`crt`, opacity ~.035), vinheta, grão `feTurbulence` 3–5%,
glow carmesim só em headline/elemento-chave
(`text-shadow 0 0 12px rgba(224,36,31,.5)`).

---

## 6. A11y baseline (valores calculados por fórmula WCAG — Orbita valida com tooling)

Contraste sobre `#050506`:

| par | razão | veredicto |
|---|---|---|
| alabaster-100 / void-950 | ≈15.6:1 | AAA |
| alabaster-300 / void-950 | ≈9.6:1 | AAA |
| alabaster-400 / void-950 | ≈6.9:1 | AA (todo uso) |
| ember / void-950 | ≈4.3:1 | AA só large/UI (3:1); **texto pequeno carmesim = `ember-text` (≈6.2:1)** |
| ember / paper-100 | ≈3.9:1 | UI/large; texto pequeno usa `paper-ink` |
| sev-critical / high / low sobre void-950 | ≈5.4 / ≈4.7 / ≈12:1 | AA |
| alabaster-500 | ≈1.9:1 | **proibido como texto legível** — só decorativo `aria-hidden` |

Foco: `:focus-visible` global `outline 2px ember offset 2` + marcador de foco
de linha (§3). ASCII decorativo `aria-hidden`. Touch targets ≥ 44px.
Scanlines/vinheta/grão nunca sobre a leitura de texto crítico.
`prefers-reduced-motion` cobre todo loop.

---

## 7. O que nunca fazer (anti-slop — P0 no review)

- Cor crua em componente (só tokens); `!important`; segundo acento; roxo.
- Serifa em corpo, tabela ou botão; raio > 6px; sombra difusa com blur.
- Card branco sobre void; gradiente sem justificação física; `#000` puro.
- Animar `box-shadow`, `filter` em loop, ou layout; parallax; matrix rain;
  cursor spam; ASCII gigante competindo com conteúdo; ícones SVG genéricos
  onde `> ✓ ✗ ▸ █ ▸` bastam.
- Cor fora de contraste AA; perder `:focus-visible`; quebrar o caminho de
  reduced-motion.
- Renomear utilities `surface-*` / `glow-ember` / `ring-ember` sem migração.
- `volt` em código novo (usar `ember`); alias só para código legado.

---

## 8. Migração e governança

Fases restantes (após este doc, na ordem):

1. `globals.css`: raio 0/2/4/6 (remover 10/12/full), remover sombras difusas,
   `--font-serif` fora, adicionar `ember-text`, `state-queued` e semânticos §2.2.
2. `components/ui/*`: reskin conforme §2/§3 (APIs Base UI intactas).
3. Landing: nav pílula → prompt-line; display mono; saída de qualquer serifa.
4. Timeline: halo carmesim no running (desambiguação com sev-high).
5. Novos: `EmptyState`, `PromptLine`, `TerminalWindow`, `ExitCode`, `Toast`.
6. Skill `profinite-design-review`: actualizar gates para os nomes v2
   (usa a tabela de aliases §2.3) e apontar para este doc.

**Contract de PR:** todo PR de UI valida contra a matriz §3 (estados) e §1.1
(leis) via `profinite-design-review`; estado ausente = P1, violação de
identidade ou a11y = P0.

**Verificação:** `bash PTAAS/app/scripts/ci.sh`; browser 1440×900 e 390×844;
zero overflow; contraste AA; reduced-motion parado; screenshots em
`PTAAS/app/docs/preview/`.
