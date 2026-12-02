# PROFANUS — DESIGN.md v4 (exposed ledger)

> Substitui a v3 ("a prova é o objeto"), arquivada em
> `design/DESIGN-v3-proof-legado.md`. Fonte de verdade para identidade,
> tokens, motion, componentes e estados, da landing ao console.
> Implementação: `app/globals.css` (`@theme static`); espelho em
> `design/tokens.json` (v3.0). Arrays de motion em `lib/motion.ts`.

## 1 · Conceito

**exposed ledger** — a estrutura aparece, nunca decora. Cada moldura, índice,
coordenada e leitura é um registro verdadeiro: relógio UTC real, progresso real
da varredura, latência real de `/api/healthz`, contagens reais. Número que não é
verdadeiro não vai para produção.

Tensão (a única quebra de grelha):
- Landing ≥1024: o h1 ocupa as colunas 1–8 e o frame da consola as colunas 7–12;
  o título cruza a faixa de cabeçalho vazia do frame. Abaixo de 1024 empilha.
- Console ≥1280: o índice `/0N` do page-header fica pendurado na margem esquerda.

Densidade: landing `airy` (uma ideia por ecrã); console `dense` (dados primeiro).

## Colors

Dois temas: escuro (`void-*`, padrão do sistema) e claro “Luz quente” (papel/creme, opcional).
Campo neutro quente, um acento saturado em <10% da superfície.
Os valores abaixo espelham `app/globals.css`.

| Tema escuro · token | hex | uso |
|---|---|---|
| `void-950` | `#0a0909` | página (`surface-base`) |
| `void-900` | `#100e0e` | painel / frame |
| `void-850` | `#171414` | elevado, th, header bar |
| `void-800` | `#1f1b1b` | interativo, hover de linha, skeleton |
| `void-700` | `#2b2525` | hairline decorativa |
| `void-600` | `#463d3c` | borda de frame, cruzetas |
| `line-ui` | `#6e6462` | borda interativa |
| `alabaster-100` | `#ede8e3` | texto primário |
| `alabaster-300` | `#b0a8a4` | secundário |
| `alabaster-400` | `#948b87` | meta |
| `ember` | `#ec2f24` | preenchimento de acento |
| `ember-hot` | `#ff7a45` | hover primário, focus ring, scan-meter |
| `blood` | `#b41612` | active primário |
| `ember-text` | `#ff5a4a` | texto de acento |
| `on-ember` | `#0a0909` | texto sobre ember |
| `ember-wash` | ember 10% sobre `void-950` | seleção, tab ativa |

| Tema claro “Luz quente” · token | hex |
|---|---|
| `void-950` | `#f5f2ee` |
| `void-900` | `#fbfaf7` |
| `void-850` | `#efebe6` |
| `void-800` | `#e6e0da` |
| `void-700` | `#dbd4cd` |
| `void-600` | `#b8afa8` |
| `line-ui` | `#857b76` |
| `alabaster-100` | `#1b1615` |
| `alabaster-300` | `#4d4542` |
| `alabaster-400` | `#675e5a` |
| `ember` | `#bf241b` |
| `ember-hot` | `#b3211a` |
| `blood` | `#8c140f` |
| `ember-text` | `#b11c13` |
| `on-ember` / `on-blood` | `#fbfaf7` |
| `ember-wash` | ember 8% sobre `#fbfaf7` |

O tema claro (opcional) é aplicado pelo marcador `.theme-light` no `<body>`, que remapeia
os tokens semânticos na raiz. A família de papel (`.scope-paper` e impressão)
usa os valores próprios abaixo:

| token | hex |
|---|---|
| `paper` / `paper-100` | `#ece7e1` |
| `paper-200` | `#e2dcd5` |
| `paper-line` | `#7d7470` |
| `paper-ink` | `#120f0e` |
| `paper-ink-2` | `#5c5450` |
| `paper-accent` | `#a8191a` |
| `paper-accent-ink` | `#f7f2ee` |
| `paper-danger` | `#b3140f` |
| `paper-ok` | `#0f6a3f` |

O seletor “Luz quente” (`components/fx/warm-light.tsx`) controla o filtro
âmbar sobre o tema atual; não troca `.theme-light`. `--color-warm-light` é
`#ffb54a`, com opacidade `0.16`.

Severidade/estado: crit #FF4D4D · high #FF8A4C · med #F5B83D · low #5CDBD3 ·
ok #3DDC84 · running #F59E0B. A forma do badge também codifica a severidade
(quadrado cheio crit/high, meio med, vazio low/info) — nunca só a cor.

Aliases legacy (`ink*`, `line`, `text`, `text-dim`) apontam para os valores
acima e são proibidos em código novo.

## Typography

Três faces, três papéis:
- Chakra Petch 600/700 (`font-display`): display e números de destaque, só caixa alta.
- JetBrains Mono (`font-mono`): dado. Hosts, datas, durações, contagens, ids, rótulos HUD.
- IBM Plex Sans 400/500/600 (`font-text`): prosa e títulos do console. É o
  padrão herdado dentro de `app/(app)/layout.tsx`; o marketing segue em mono.

Regra: se o texto é lido como frase, é sans; se é copiado, comparado ou
medido, leva `font-mono` explícito.

| passo | fonte | tamanho / entrelinha | notas |
|---|---|---|---|
| display | Chakra 700 caps | clamp(44px, 6vw + 8px, 96px) / 0.95 | -0.02em |
| h2 | Chakra 700 caps | clamp(24px, 1.6vw + 14px, 32px) / 1 | -0.01em; também números de KPI |
| h3 | sans 500 | 18 / 24 | frase-resumo, títulos de seção grandes |
| body | sans 400–500 · mono 400 para dado | 14 / 22 | valores de dado ficam em body, não em micro |
| micro | mono 500 caps | 12 / 16 | +0.08em só em caixa alta; minúsculas usam `tracking-normal` |

Todo número: `tabular-nums`. Sem tamanhos arbitrários (`text-[..]`). Títulos
de achado quebram em até 2 linhas (`line-clamp-2`), não truncam.

## 4 · Espaço e grelha

- Passos dentro de componentes: 4 / 8 / 12 / 20 / 32 / 52. Entre secções: 96 / 128.
- 12 colunas. Moldura externa da landing máx. 1440 com réguas laterais 1px
  void-700 de altura total; conteúdo máx. 1280.
- Gutters 24 (≥1024) / 20 (768) / 16 (370–390); margens 32 / 24 / 16.
- Breakpoints 640 · 768 · 1024 · 1280.
- Ordem de colapso: (1) sobreposição do hero → empilha <1024; (2) faixas de 3–4
  células → 2 colunas em 768, 1 coluna <640 (bordas partilhadas mantidas);
  (3) tabelas → linhas empilhadas <640; (4) nav do site e do console → menu <1024.
- Console: conteúdo máx. 1280; detalhes 8/4 (principal / livro-razão de meta);
  listas largura total.

## 5 · Forma e profundidade

- Raio 0 em tudo. O canto é chanfrado (`chamfer`, canto superior direito, 12px;
  8px no botão lg).
- Exceção: os dois cards de demonstração do hero (`HeroTerminal`, `ConsoleFrame`)
  usam `GlassSurface` (components/vendor/glass-surface.tsx, React Bits) com raios
  concêntricos — `rounded-card` 12 → `rounded-inset` 8 → `rounded-chip` 6,
  marcadores `rounded-dot`. Vidro: `backdrop-filter` com refração SVG no Chromium
  (blur 14 + saturate 1.4; fosco puro em Safari/Firefox), tinta void-900 48%,
  aro em inset alabaster (sem sombra projetada). Texto em JetBrains Mono 800.
  É a única exceção ao veto de blur/`backdrop-blur` abaixo.
- Profundidade plana: hairlines + grain (ruído .04 e scanlines na landing/auth;
  .02 no console). Nenhuma sombra, nenhum blur, nenhum `backdrop-blur`.
- `frame`: bg void-900, borda 1px void-600, clip chanfrado com diagonal em
  `::after`. Header bar opcional de 36px (section-label à esquerda, leitura à
  direita). Variantes: `frame-accent` (2px ember no topo), `frame-flush` (sem chanfro).
- Cruzetas "+" 9×9, stroke 1.25, square cap, void-600; no máximo 4 por viewport.
- `hazard`: faixa diagonal 135° ember/void-950 (14px/14px), 32px de altura, só no
  `HazardBand`.
- Ícones: SVG próprio (`components/ui/icon.tsx`), stroke 1.5 (1.25 a partir de 20px),
  `strokeLinecap="square"`, junções em miter.

## 6 · Motion

Linguagem: **as leituras imprimem da esquerda para a direita**.

| uso | propriedade | duração | curva |
|---|---|---|---|
| reveal | clip-path inset(0 100% 0 0)→inset(0) + opacity | 240ms, stagger 30ms, total ≤360ms | smooth |
| hover cor/borda/fundo | color, border-color, background-color | 140ms | smooth |
| seta ↗ | translate(2px,-2px) | 140ms | snap |
| press | translateY(1px) | 90ms | snap |
| FAQ +→× | rotate 45° | 140ms | snap |
| progresso | células / scaleX | 240ms | smooth |
| cursor | opacity | 1s steps(2) | — |

- `ease-smooth` cubic-bezier(.22,1,.36,1) — continuidade espacial.
  `ease-snap` cubic-bezier(.34,1.56,.64,1) — feedback de estado.
- Durações `--motion-dur-1..5` = 90 / 140 / 240 / 360 / 600ms.
- `linear` só em loops constantes. Nunca `transition-all`.
- Reveal anima hierarquia (rótulos, títulos, linhas), nunca molduras ou decoração.
- O relógio muda sem animação (é dado, não motion).
- Reduced motion: sem transform nem clip-path; só opacidade 120ms; cursor
  estático; scan-meter salta; ScrollStatement no estado final; ProofStack3D em
  frame parado. O relógio continua a correr.

## 7 · Estados

Focus-visible em todo o lado: outline 2px ember-hot, offset 2px; inset -2px em
elementos chanfrados/clipados e linhas de tabela.

- **Botão** — primário: ember, texto on-ember, micro 600 caps, "↗" no fim.
  Hover ember-hot + seta; active blood. Outline: void-900 + line-ui; hover borda
  a400, bg void-800. Ghost: hover a100 + sublinhado ember. Disabled: bg void-850,
  borda void-700, texto a400, sem hover. Loading: rótulo mantido, "_" a piscar,
  `aria-busy`, largura travada. Alturas sm 32 · md 36 · lg 44; ícone 36×36.
- **Badge** — altura 20, borda sev/40, fundo sev/10, micro caps, quadrado 6px.
- **Campo** — altura 40; repouso line-ui; hover a400; foco ember-hot + outline;
  erro borda crit + micro "ERRO — <msg>" em ember-text via `aria-describedby`;
  disabled bg void-950, borda void-700, texto a400; textarea cresce até 8 linhas.
- **Frame** — vazio: header + frase micro a400 + CTA; loading: blocos void-800 a
  .5↔1 em 600ms steps(2) (reduced: .7 estático); erro: 2px crit no topo +
  mensagem + "Tentar de novo".
- **Tabela** — th micro caps a400 em void-850, 36px; linhas 44 (densa 36);
  hover bg void-800 + trilho ember 2px; selecionada ember-wash; host/hash com
  truncagem e `title`; vazio = uma célula a toda a largura; loading = 6 linhas
  skeleton na altura real.
- **Nav / tabs** — ativo ember-text (tabs: a100 + ember-wash) + 2px ember em baixo;
  hover a100 em void-850.
- **HUD** — `SysClock` renderiza "--:--:--" no SSR e depois vive;
  `StatusStrip` "VERIFICANDO_" → "SERVIDOR RESPONDE · 42 MS" (ponto ok) →
  "SERVIDOR SEM RESPOSTA" (crit); um fetch quando entra em vista, sem polling.
- **Dialog** — frame chanfrado, entra com o wipe de 240ms, backdrop void-950/85,
  sem blur; Esc/backdrop fecha; focus trap e retorno.

## Components

`components/hud/`: `Frame`, `Crosshair`, `SectionLabel` ("/02  COMO FUNCIONA",
rail ao lado do título — nunca eyebrow), `SysClock`, `Readout` (chave a400 ·
valor a100), `ScanMeter` (24 células 4×10, `role="progressbar"`),
`StatusStrip`, `HazardBand`.

`components/ui/`: button (+ `buttonClasses()` para `<Link>`), badge, field,
toggle (trilho quadrado 36×20, polegar 14), tabs indexadas
("01 Pedido  02 Resposta  03 Correção"), dialog, kbd, code-block, skeleton,
status-mark.

Navegação: barra do site em células (64px, divisórias void-700, "+" entre links,
SIS_HORA ≥1280, "Pedir varredura ↗"); barra do console com abas indexadas;
barra de estado do console em baixo (28px). Page-header: índice pendurado + h2 +
descrição + meta + ações. Footer: colunas micro + hazard band com
"> POSSE PRIMEIRO_".

## 9 · Páginas

| rota | trabalho | CTA |
|---|---|---|
| / | provar o método com um achado real | Pedir varredura |
| /precos | planos + tabela comparativa | Falar com vendas / Pedir varredura |
| /docs | manual indexado (rail + prosa) | copiar comando |
| /login · /registro | entrar · criar organização | Entrar · Criar conta |
| /dashboard | estado da superfície + o que pede atenção | Novo alvo |
| /assets · /assets/[id] | alvos e registro de posse (TXT) | Adicionar alvo · Verificar posse / Iniciar varredura |
| /runs · /runs/[id] | varreduras, fases E0–E5, telemetria | Atualizar |
| /findings · /findings/[id] | achados por severidade; pedido/resposta/correção/hash | Baixar .md |
| /creditos | saldo + livro de créditos | Comprar créditos |
| 404 pública · 404 console | — | Voltar ao início · Voltar ao painel |

Landing, por ordem: /01 Superfície (hero + ConsoleFrame) · /02 Quem acreditou
primeiro (grelha estática de logos) · /03 Um achado real (frame-accent tipo
documento, cabeçalho "· SHA-256") · /04 Como funciona (faixa de 3 células +
ProofStack3D) · /05 Cobertura (testamos "+" / fica de fora "×") · statement ·
/06 Planos (3 frames, o do meio accent "RECOMENDADO") · /07 Perguntas ·
/08 Pedido (banda de 3 células com leituras reais) · footer.

## 10 · Copy (pt-BR)

- Headline "A superfície muda. A prova acompanha." · subhead "Verificação
  contínua da superfície de ataque. Cada achado chega com o pedido, a resposta e
  o hash — pronto para colar no ticket."
- HUD: "SIS_HORA 23:47:12 UTC" · "VARREDURA 64%" · "ALVOS 12 / CRÍTICOS 1 /
  EM CURSO 2" · "SOMENTE LEITURA · TAXA LIMITADA".
- Vazio — alvos: "Nenhum alvo ainda. Adicione um domínio e confirme a posse — a
  primeira varredura sai logo depois." · achados: "Nenhum achado nesta
  superfície. A varredura terminou com cobertura, horário e hash — ausência de
  achado é um resultado." · varreduras: "Nenhuma varredura ainda. Confirme a
  posse de um alvo para liberar a primeira." · créditos: "Nenhum movimento de
  créditos ainda."
- Loading "Carregando evidência_" · erro "O console não respondeu. Nada foi
  alterado." · 404 "Este endereço não está na superfície." / "Este registro não
  existe nesta organização."
- Idioma: pt-BR em todo o produto, tratando o usuário por "você" (decidido em
  2026-12-01). Glossário: senha (não palavra-passe), console, baixar, arquivo,
  conexão, usuário, cadastro/cadastrar (conta e alvo), registro TXT, log do run.

## 11 · Proibido

Sombras, blur, `backdrop-blur`, `rounded-*` ≠ none, `#000`/`#fff` de fundo,
`transition-all`, `ease`/`linear` em UI, gradiente roxo, texto em gradiente,
eyebrow acima de título, `animate-ping`, valores arbitrários
`ease-[..]`/`duration-[..]`/`text-[..]`, lorem ipsum, "Coming soon", números
inventados.

## 12 · Descartado

- Da referência: verde-lima, rail lateral vertical, imagens glitch, mapa-múndi,
  números de sensor inventados, grelha de cards com setas, signup por email.
- Do site anterior: glare, beam, Magnetic, Tilt3D, console-float, pointer-glow,
  radar-rings, hero-aura/halftone, surface-heat/plume/forged/chrome, glow de
  texto, secções em papel claro, marquee de clientes, wordmark gigante do footer.
- Ficheiros não importados mas mantidos (usados por `app/lab/sentinela`):
  `components/fx/shell-nav.tsx`, `components/fx/glow-frame.tsx`,
  `components/engraving/sentinel.tsx`, `components/ascii/ascii-stage.tsx`.

## 13 · Histórico

- v4 (2026-11-30) exposed ledger — este documento.
- v3 "a prova é o objeto" — `design/DESIGN-v3-proof-legado.md`.
- Ember original — `design/DESIGN-EMBER-legado.md`.
