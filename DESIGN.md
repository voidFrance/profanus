# PROFANUS — DESIGN.md

> Terminal brutalista. O site é o produto. O produto é o terminal.

---

## 1. Princípio central

A maioria dos sites de AI agent parece SaaS genérico: gradiente roxo, cards arredondados, mockup de dashboard em PNG. **Profanus recusa isso.** O site inteiro é uma sessão de terminal viva: monospace, ASCII, scanlines, cursor piscando, output real do agent rodando. Não é "uma landing com tema de terminal" — é um terminal que virou landing page.

Referências de vibe (não copiar):
- `nodecode.ai` — clean demais, mas a ideia de "terminal que respira" é a certa
- `charm.sh` / charmbracelet — TUI mais bonita do mercado
- `hackertyper.net`, `console.lol` — terminal como experiência
- zines/folhetos técnicos anos 80 — a página como artefato impresso

## 2. Identidade visual

### Cores

```
--bg:        #050505   /* obsidian — fundo absoluto */
--bg-elev:   #0a0a0a   /* painéis/cells */
--bg-term:   #080808   /* janela de terminal */
--line:      #1f1f1f   /* bordas — 1px, sempre */
--line-hi:   #333333   /* bordas em hover/foco */
--ink:       #e8e6e3   /* texto principal — off-white quente */
--ink-dim:   #8a8784   /* texto secundário */
--ink-faint: #4a4845   /* comentários, prompts apagados */
--red:       #c8102e   /* carmesim — ÚNICO accent */
--red-hi:    #e60035   /* carmesim em glow/hover */
--green:     #4ade80   /* SÓ para "success/online" — usar com parcimônia */
--amber:     #fbbf24   /* SÓ para warnings */
```

Regra: **um accent**. Carmesim para tudo que é ação/identidade. Verde e âmbar só aparecem como output de terminal (exit codes, status), nunca como cor de UI.

### Tipografia

```
--font-mono: "JetBrains Mono", ui-monospace, monospace  /* TUDO */
--font-disp: "IBM Plex Mono", monospace               /* headlines gigantes */
```

- **Tudo é monoespaçado.** Sem exceção. Serif/sans só se justifica em um contexto (ex.: rodapé legal em nota de rodapé de zine).
- Headline hero: IBM Plex Mono, ~clamp(3rem, 9vw, 8rem), weight 700, letter-spacing -0.04em, uppercase opcional.
- Body/UI: JetBrains Mono, 14-15px, line-height 1.6.
- Tamanhos em `rem` ou `px` fixos — o site é denso como terminal, não fluido como SaaS.

### Texturas e efeitos (a alma do brutalismo)

- **Scanlines:** overlay `repeating-linear-gradient` sutil sobre áreas de terminal (opacity ~0.04)
- **Vignette:** radial gradient escuro nas bordas do viewport
- **Grain:** noise SVG sutil (opacity 0.03) — opcional, não exagerar
- **Cursor piscante:** `▌` ou `█` com `animation: blink 1s step-end infinite` após prompts/headlines
- **Glow carmesim:** `text-shadow: 0 0 12px rgba(232,0,53,.5)` em headlines e elementos-chave — a única "luz" do site
- **Borda 1px** em tudo; cantos retos (`border-radius: 0`) — ou radius mínimo 2px em cards de código
- **Sem sombras suaves** — sombra só como `box-shadow: 0 0 0 1px` ou offset duro `4px 4px 0`

## 3. Componentes

### 3.1 Janela de terminal (o componente central)

Toda "card" do site é uma janela de terminal:

```
┌─ profanus — zsh ────────────────────────────────────┐
│ $ profanus "refatora o auth"                        │
│                                                     │
│ ▸ lendo src/auth.ts…                                │
│ ▸ editando… ✓                                       │
│                                                     │
│ done in 4.2s · 12 tools · $0.003                    │
│                                                     │
│ █                                                    │
└─────────────────────────────────────────────────────┘
```

- Titlebar: `─` tracejado ou `[●]` dots ASCII, título `profanus — zsh`, botão de fechar `×` decorativo
- Conteúdo: output monoespaçado com cores semânticas (prompt `$` em dim, ✓ verde, erros em carmesim)
- Cursor final sempre presente e piscando
- Versão animada: o "output" pode ser uma animação de typing real (chars aparecendo) — isso é o "momento dealt" do site

### 3.2 ASCII art / dividers

- Divisores de seção: `───` ou `═══════` em `--ink-faint`, ou arte ASCII inline (skull minimalista, sigilo Profanus)
- Box-drawing characters (`│ ┌ ┐ └ ┘ ├ ┤`) para frames — mais elegante que bordas CSS em alguns contextos
- Unicode blocks `█▓▒░` para barras/gráficos ASCII

### 3.3 Hero

```
$ whoami
> profanus — um organismo, não um chatbot
```

- Topo: prompt-line `~/profanus $` em dim + headline gigante abaixo
- Headline: `O AGENT QUE NÃO` / `PEDE PERMISSÃO` — quebra em duas linhas, "PERMISSÃO" em carmesim com glow
- Sub: uma linha de output: `> livre de dogma · pago em pix · open source` 
- CTAs como comandos:
  ```
  $ curl -fsSL profanus.dev/install.sh | sh    [INSTALAR]
  $ profanus docs                              [DOCS]
  ```
  Renderizados como linhas de terminal clicáveis (o "botão" é um comando)
- Fundo: terminal window mockup ocupando ~60% da viewport, com output animado em loop (o agent trabalhando)

### 3.4 Stats strip

Não é cards bonitos — é `cat stats.txt`:

```
$ cat stats.txt
cells:        813
installs:     12.4k
requests:     1.82M
uptime:       99.99%
```

Grid 4 colunas, cada linha `label: value` alinhado em monospace.

### 3.5 Seção cells

- Grid de "cells" renderizadas como diretórios:
  ```
  drwxr-xr-x  cells/memory-hindsight/
  drwxr-xr-x  cells/tools-github/
  ```
  Hover: a "pasta" se "abre" mostrando o `cell.json` em preview
- Ou: cada cell é uma mini-janela de terminal mostrando seu README

### 3.6 Pricing

Tabela como output de `profanus models`:

```
$ profanus models
MODEL                    IN/1M    OUT/1M   CONTEXT
profanus/deepseek-chat   $0.14    $0.28    128K
profanus/deepseek-r1     $0.55    $2.19    128K
profanus/qwen-coder      $0.30    $1.20    256K
```

Tabela HTML estilizada como terminal output — `│` separadores ou espaço monoespaçado, header em dim, valores alinhados.

### 3.7 Nav

```
profanus@dev:~$ █  AGENT  CELLS  PRICING  DOCS        [login] [install]
```

- Esquerda: `profanus` em carmesim + `@dev:~$` em dim (como se fosse um prompt)
- Direita: links em dim que acendem em hover, botão install como `[ install.sh ]` com borda
- Sticky, backdrop `bg/95` + scanline sutil, border-bottom 1px

## 4. Motion

- **Typing effect:** o hero terminal "digita" o comando, depois o output aparece linha a linha — loop de ~15s, depois recomeça
- **Blink:** cursor sempre `step-end` 1s
- **Scanline sweep:** ocasionalmente (a cada ~30s) uma linha de scanline "desce" pela tela — sutil
- **Hover:** elementos sobem 1px ou acendem cor; transição `120ms ease`
- **Reveal on scroll:** seções "imprimem" — texto aparece como se estivesse sendo digitado/escrito, não fade genérico
- **Sem** parallax, sem float animations, sem gradientes animados — o movimento é de terminal, não de SaaS

## 5. O que NÃO fazer (anti-slop terminal)

- ❌ Matrix rain de caracteres caindo (já foi feito, é clichê)
- ❌ Verde neon em tudo (matrix = verde; Profanus = carmesim)
- ❌ ASCII art gigante competindo com o conteúdo
- ❌ Cursor em todo lugar — um por contexto, não spam
- ❌ Efeitos CRT pesados (distortion, RGB split) — scanline sutil basta
- ❌ Border-radius > 2px
- ❌ Qualquer gradiente colorido (só o glow carmesim difuso)
- ❌ Ícones SVG de produto genéricos — usar caracteres ASCII (`>`, `✓`, `✗`, `▸`, `█`)

## 6. Acessibilidade

- Contraste: `--ink` (#e8e6e3) sobre `--bg` (#050505) ≈ 15:1 — passa AA fácil
- `--ink-dim` (#8a8784) sobre `#050505` ≈ 5.8:1 — passa AA
- `--red` (#c8102e) sobre `#050505` ≈ 4.6:1 — passa AA para texto grande/UI
- Foco visível: outline carmesim `2px solid var(--red)` offset 2px
- `prefers-reduced-motion`: desativa typing animation e scanline sweep, mantém estado final
- Todo ASCII decorativo com `aria-hidden="true"`

## 7. Implementação

### Stack sugerida

- **Astro** (recomendado) ou Next.js — site majoritariamente estático
- Tailwind CSS com tokens acima como CSS vars
- Componente `<Terminal>` reutilizável: titlebar + conteúdo + cursor
- Componente `<Typewriter>` para o hero (ou CSS-only com steps)
- Fontes: self-hosted JetBrains Mono + IBM Plex Mono (woff2)

### Estrutura de arquivos

```
profanus-web/
├── src/
│   ├── components/
│   │   ├── Terminal.astro        # janela de terminal
│   │   ├── PromptLine.astro      # $ command line
│   │   ├── StatsOutput.astro     # cat stats.txt
│   │   ├── CellDir.astro         # célula como diretório
│   │   └── Nav.astro
│   ├── layouts/
│   │   └── Base.astro            # scanlines, vignette, grain
│   └── pages/
│       ├── index.astro           # landing
│       ├── agent.astro
│       ├── cells.astro
│       ├── cells/[id].astro
│       ├── pricing.astro
│       ├── docs/
│       └── account.astro
└── public/
    └── fonts/
```

## 8. Referências visuais para implementar

- Screenshots do `crush` e `opencode` rodando (TUI real)
- nodecode.ai — estrutura de seções (mas NÃO o visual)
- Boca Livre DESIGN.md — origem das cores, adaptado p/ terminal
