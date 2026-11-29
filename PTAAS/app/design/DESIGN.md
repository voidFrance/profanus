# Profanus — Design System v2 (editorial técnico)

Direção aprovada em 2026-11-28. Substitui o "terminal brutalista ember" (arquivo:
`DESIGN-EMBER-legado.md`). Referência estrutural: `boca.agendapix.dev.br` (propriedade do
mesmo dono). **A estrutura é a da referência; a paleta é a do Profanus** — obsidiana quente
+ vermelho de brasa, com secções em papel.

O que muda de facto: tipografia editorial (Geist + Cormorant itálico), nav em pílula
flutuante, cards de 8–10px, secções alternando void/papel, números em mono, índice de
progresso na margem, e movimento contínuo (marquee, contadores, reveal, glare, esfera).

---

## 0. Orçamento de ruído (v2.1 — vinculativo)

A referência é densa de propósito. O Profanus não é: cada ecrã tem de responder a **uma**
pergunta e ter **uma** acção principal.

1. **Zero códigos internos na cara do utilizador.** `E0…E5`, `CWE`, `CVSS`, `run-048` e nomes
   de gates não aparecem em títulos, eyebrows, chips de navegação ou tickers. Vivem no detalhe
   do achado e no `.md`. Na UI diz-se "varredura", "coleta", "teste", "prova".
2. **Uma eyebrow por página, no máximo.** Se o título já diz o que é, a eyebrow sai.
3. **Máximo 3 elementos por bloco** (título, uma linha de apoio, conteúdo). Sem meta-chips,
   sem contadores decorativos, sem "status strip" no herói.
4. **Uma CTA primária por ecrã.** Secundária só quando há mesmo um segundo caminho.
5. **Nav com 2 links + 2 acções.** Nada de 4 links e 3 botões.
6. **Números só quando provam algo.** Estatísticas de vaidade (instalações, uptime) saem.
7. **Revelação progressiva.** Detalhe técnico fica atrás de um "ver evidência", não na lista.
8. **Densidade do console:** cabeçalho = título + uma linha. Tabelas com uma única acção por
   linha. Filtros só os que mudam a decisão (estado, severidade).

Regra prática: se um elemento não muda a decisão do utilizador nem prova uma afirmação, sai.


---

## 1. Paleta (tokens, sem excepção)

| token | valor | uso |
|---|---|---|
| `void-950` | `#050506` | fundo base |
| `void-900` | `#0B0B0E` | cards, painéis |
| `void-850` | `#111116` | elevação 1 |
| `void-800` | `#18181F` | elevação 2 / hover |
| `void-700` | `#23232B` | bordas 1px |
| `void-600` | `#353542` | bordas activas |
| `paper-100` | `#F2F0E8` | secções claras |
| `paper-200` | `#E5E2D7` | linhas no papel |
| `paper-ink` | `#09090B` | texto sobre papel |
| `paper-ink-2` | `#4A4A52` | texto secundário sobre papel |
| `alabaster-100` | `#F4F3EE` | texto primário |
| `alabaster-300` | `#A1A1AA` | texto secundário |
| `alabaster-400` | `#8E8E98` | legendas, mono |
| `ember` | `#E0241F` | **acento único** |
| `ember-hot` | `#FF7A45` | calor, hover, serifa de destaque |
| `blood` | `#B41612` | profundidade, bordas activas |
| `ok/warn/err` | `#22C55E / #F59E0B / #EF4444` | severidade |

Regras: um acento (ember). `ember-hot` só como calor. Nada de roxo, nada de gradiente
decorativo. Sobre `ember` sólido, texto branco (4.73:1). Sobre papel, `paper-ink`.

Aliases de migração: `ink→void-950`, `ink-2→void-900`, `ink-3→void-850`, `line→void-700`,
`text→alabaster-100`, `text-dim→alabaster-300`. Os utilitários Tailwind existentes
(`bg-ink-2`, `text-ember`, `border-line`) continuam a funcionar com os valores novos.

## 2. Tipografia

- **Sans:** Geist 300–700 — títulos, corpo, botões.
- **Mono:** Geist Mono 400/500 — labels, números, código, tabelas.
- **Serifa:** Cormorant Garamond itálico 600 — **só a segunda linha do título** e ênfases
  editoriais ("A prova acompanha.", "do DNS ao hash."). Nunca em corpo nem em UI.
- Escala: `h1` `clamp(3rem, 5.4vw, 5rem)/0.98` tracking `-0.035em`; `h2`
  `clamp(2rem, 3.6vw, 2.9rem)/1.06` tracking `-0.03em`; corpo 15–16px/1.65; mono UI 10.5–12px
  com `letter-spacing .12–.18em` em labels.
- Números sempre `tabular-nums`; contadores com count-up.

## 3. Espaço, forma, superfície

- Escala de 4px; `--wrap: 1180px`; gutters 24px.
- Secções: `padding-block: 120px` (desktop) / `88px` (mobile).
- Raios: `4` (chips), `8` (botões/inputs), `10` (cards), `12` (nav/planos).
- Cards: `bg void-900`, `border 1px void-700`, sem sombra; hover eleva 3px e acende a borda
  para `ember/48`.
- Papel: `paper-100` com `paper-ink`; cards continuam escuros (contraste intencional).
- Regra de secção: `01 · ARQUITECTURA` em mono, quadrado ember antes do texto.

## 4. Componentes

1. **Nav dock** — pílula fixa a 14px do topo, `backdrop-blur`, marca 28px ember com "P",
   wordmark `PROFANUS` com tracking .22em, **2 links** (`Como funciona`, `Planos`), à direita
   `Entrar` (ghost) e `Pedir varredura` (ember com glare). <700px: só marca + CTA.
2. **Botões** — `ghost` (texto), `line` (borda void-600), `volt` (ember sólido + glare sweep
   no hover + `translateY(-1px)`). Alturas 34/40/48. Foco `2px ember` offset 2.
3. **Tabs** — segmented control `void-850` com pílula activa `void-700`; `aria-selected`.
4. **Card de código** — mono 12.25/1.75, tokens `k` (ember), `s` (verde), `c` (dim), `n` (âmbar).
5. **Passos** — 3 passos em linguagem simples ("Provamos a posse", "Testamos a superfície",
   "Entregamos a prova"). Sem códigos de fase.
6. **Stats** — só quando provam algo (ex.: nº de provas do próprio cliente). Sem números de
   vaidade; máximo 3.
7. **Plans** — 3 colunas, card quente com borda ember e chip `RECOMENDADO`.
8. **FAQ** — `<details>` com "+" que roda 45°, linha `void-700`.
9. ~~Índice lateral~~ — fora por omissão (ruído).

## 5. Movimento (o contrato)

Tudo respeita `prefers-reduced-motion: reduce` (estado final, sem loops). Só `transform`,
`opacity`, `filter` **no reveal** (blur permitido por ser entrada, nunca em loop).

| efeito | onde | como |
|---|---|---|
| Halftone sphere | hero | canvas de pontos 3D, rotação lenta, calor no ponteiro, decaimento .965/frame |
| Glare sweep | botão primário | pseudo-elemento, `translateX` 120%, 700ms `ease-out` |
| Magnetic hover | botões (ponteiro fino) | deslocamento máx 3px/2px, volta ao sair |
| Reveal | secções | `opacity+translateY(26px)` 700ms; variante `blur(10px)` 800ms |
| Tabs | code card | troca de conteúdo + estado `aria-selected` |

Sem marquee, sem índice lateral, sem count-up decorativo na landing. Movimento é para
orientar e confirmar, não para preencher ecrã. Marquee/rail ficam disponíveis como utilitários
(`.band`, `.rail`) mas **não** entram na página por omissão.

Curvas: `--ease-out cubic-bezier(.23,1,.32,1)`, `--ease-drawer cubic-bezier(.32,.72,0,1)`.
Durações: 200 (micro), 250 (hover), 700–800 (entrada), 38s (marquee).

## 6. Evidência de MCPs

- **thinkUI** (`find_ui_elements`, animados): botões magnéticos/hover com sombra estática e
  transição — fundamentou o `glare-btn` + `translateY` sem animar `box-shadow` (MIT, Uiverse).
- **magicui** (`searchRegistryItems`/`getRegistryItem`): `marquee`, `number-ticker`,
  `blur-fade`, `dock`, `scroll-based-velocity`, `dia-text-reveal` — vocabulário de movimento
  escolhido; reimplementado em CSS/JS próprio, sem novo runtime.

## 7. O que nunca fazer

- Cor crua em componente (só tokens); `!important`; segundo acento.
- Serifa em corpo de texto, tabela ou botão.
- Card branco sobre void; gradiente sem justificação (luz, calor, metal).
- Animar `box-shadow`, `filter` em loop, ou propriedades de layout.
- Perder `:focus-visible`, contraste AA, ou o caminho de reduced-motion.
- Mudar nomes de utilitários `surface-*`/`glow-ember`/`ring-ember` sem migração.

## 8. Verificação

`bash app/scripts/ci.sh`; browser 1440×900 e 390×844; zero overflow; contraste AA;
reduced-motion com animações paradas; screenshots em `docs/preview/`.
