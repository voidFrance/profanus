# Profanus — Design System v3 ("Guardião")

Direção de 29/11/2026. Substitui a v2 editorial (`DESIGN-v2-editorial-legado.md`) e a v1
ember (`DESIGN-EMBER-legado.md`). Os nomes de tokens e utilitários antigos continuam
válidos — só os valores mudaram — para que nenhuma tela quebre na migração.

---

## 0. De onde vem a direção (referências visuais)

Cinco imagens fornecidas pelo dono do projeto foram inspecionadas uma a uma. Nenhuma é
copiada; delas saíram princípios.

| # | Referência | O que se aproveita | O que **não** se aproveita |
|---|---|---|---|
| 1 | Site monocromático com onda de fumo ("Portfolite") | Uma só fonte de luz atmosférica; muito espaço negativo; chip de eyebrow com ponto; botões em pílula com contorno; fila de logos discreta no rodapé do herói; indicação de scroll | A marca, o fumo como imagem |
| 2 | Agência com estátuas clássicas aumentadas ("HT / Helios") | Grelha visível com cruzes de registo (+) nas intersecções; display largo, maiúsculo e pesado; esferas de linha branca como halo; numeração romana de secções; cartões escuros com glifo pequeno | Estátuas, a esfera exacta, a paginação |
| 3 | Guerreiro alado barroco sobre nuvens vermelhas | Arquétipo do protector que fica de pé sobre a ameaça; diagonal dominante; vermelho como atmosfera e não como enfeite | O anjo, a pintura, o dourado |
| 4 | Figura alada em gravura com espada em chama | Textura de hachura (gravura em metal); um único acento quente sobre um tom neutro | A figura, o esqueleto |
| 5 | Site preto e vermelho com mãos robóticas ("Quantum") | Disco luminoso central como ponto focal; faixa vertical de luz vermelha; título partido em duas cores; CTA vermelho sólido + botão quadrado de seta | A homenagem à "Criação de Adão", as mãos, a marca |

Síntese aplicada ao Profanus: **um guardião blindado, original, de pé no limiar** — o nome
vem do latim *pro fanum*, "diante do templo"; o Guardião deixa entrar só o que tem posse
provada. Ele vive sobre uma grelha técnica com cruzes de registo, atrás dele um halo de
anéis de varredura e uma coluna de luz vermelha; à frente, títulos largos em branco com
a segunda linha em vermelho.

## 1. Princípios (vinculativos)

1. **Clareza antes de decoração.** Cada tela responde a uma pergunta e tem uma acção
   primária. (O orçamento de ruído da v2 continua válido: §0 do legado.)
2. **Credibilidade antes de espectáculo.** Nada de hex aleatório, terminal decorativo,
   métricas "ao vivo" inventadas. Dados ilustrativos levam sempre o rótulo
   `Demonstração`.
3. **Vermelho é sinal.** Acento de marca, estados importantes, foco, olhos do Guardião.
   Nunca preenche superfícies grandes; nunca é a única pista de severidade.
4. **Movimento explica.** Só `transform`/`opacity`; entra uma vez; respeita
   `prefers-reduced-motion`; pausa fora do ecrã; nunca sequestra o scroll.
5. **Mobile é composição própria**, não o desktop encolhido.

## 2. Tokens de cor

Valores em `app/globals.css` (`@theme`) e `design/tokens.json`.

| papel | token semântico | token de escala | valor | contraste sobre bg |
|---|---|---|---|---|
| Fundo | `bg` | `void-950` | `#08080a` | — |
| Superfície | `surface` | `void-900` | `#0f0f12` | — |
| Superfície elevada | `surface-2` | `void-850` | `#15151a` | — |
| Interactivo / hover | `surface-3` | `void-800` | `#1c1c22` | — |
| Borda | `border` | `void-700` | `#2a2a31` | — |
| Borda forte | `border-strong` | `void-600` | `#3d3d46` | — |
| Texto primário | `fg` | `alabaster-100` | `#f4f4f2` | 18.2:1 |
| Texto secundário | `fg-2` | `alabaster-300` | `#b3b3bb` | 9.6:1 |
| Texto atenuado | `fg-3` | `alabaster-400` | `#8a8a94` | 5.9:1 (4.96 sobre `surface-3`) |
| Acento (preenchimento) | `accent` | `ember` | `#e3201b` | branco por cima: 4.68:1 |
| Acento (texto/ícone) | `accent-fg` | `ember-text` | `#ff4a3d` | 6.0:1 |
| Calor (raro) | — | `ember-hot` | `#ff7a45` | 7.7:1 |
| Profundidade | — | `blood` | `#8f120e` | — |
| Sucesso | `success` | `ok` | `#22c55e` | 8.8:1 |
| Aviso | `warning` | `warn` | `#f59e0b` | — |
| Perigo | `danger` | `crit` | `#ff4d4d` | 6.1:1 |
| Foco | `focus` | — | `#ff4a3d` | anel 2px, offset 2px |

Severidade (sempre glifo + palavra): crítica `#ff4d4d`, alta `#ff7a45`, média `#f5b83d`,
baixa `#5cdbd3`, info `#8a8a94`.

Secções em papel (v2) saem das páginas públicas. `.paper` continua disponível para a
bancada `/lab/sentinela`.

## 3. Tipografia

Sem fonte nova: **Mona Sans** (variável, eixos `wdth` 75–125 e `wght`) e **JetBrains Mono**.

- `type-wide` — display largo e maiúsculo (`wdth 125`, `wght 760`, `line-height .9`).
  Só no herói e no CTA final. Todo em branco: o título não destaca uma palavra a cor.
- `type-display` / `type-whisper` — continuam para títulos internos.
- Corpo 15–17px / 1.6, `fg-2`. Mono 11–13px **só** para dado técnico real: pedidos,
  respostas, ids, rotas, registos DNS, hashes. Rótulos de interface em caixa normal.
- `tag-demo` — o único rótulo fixo: marca conteúdo ilustrativo como `Demonstração`.
- Numeração (I–IV, 1–6) só onde o conteúdo é mesmo uma sequência: os passos do método
  e os estágios de um achado.

### Onde está a ousadia

Num só lugar: o herói (Guardião + título largo). Tudo o resto é quieto. Não há reveal
em cada secção; o movimento automático é o herói a acender uma vez. O resto do movimento
responde a uma acção (abrir, trocar de passo, expandir).

## 4. Espaço, forma, superfície

- Escala de 4px; `--wrap: 1200px`; gutter 24px (16px < 640px).
- Raios: 4 (chips), 8 (botões/inputs), 12 (cartões), 999 (pílulas e nav pública).
- `grid-marks` — grelha de 120px com cruzes de registo; só em heróis e fundos de secção.
- `hatch` — hachura diagonal de gravura, 4–6% de opacidade, sobre superfícies grandes.
- Cartões: `surface` + borda `border`, sem sombra; hover sobe 2px e acende a borda.

## 5. Movimento

| efeito | onde | regra |
|---|---|---|
| Ignição | herói, uma vez | o halo desenha-se e os olhos acendem (~1.4s) ao carregar |
| Halo do Guardião | herói | rotação CSS lenta (120s), pausa fora do ecrã |
| Olhos do Guardião | todos | respiração de opacidade 3.4s; piscar a cada ~7s; seguem o ponteiro ≤3px |
| Passos da prova | `#exemplo` | troca de painel com fade 200ms; nunca avança sozinho |
| Painel do Guardião | todos | abre/fecha com translate+opacity 240ms; interrompível |
| Botões | todos | preenchimento sobe (existente) |

`prefers-reduced-motion: reduce`: tudo no estado final, sem loops, sem seguimento do ponteiro.

## 6. O Guardião

Personagem original em SVG (`components/guardian/`). Elmo angular com crista central,
viseira escura, olhos em fenda vermelha inclinados para dentro (expressão firme), placas
laterais varridas para trás (asas abstraídas em lâminas), gorjal e ombreiras em grafite com
arestas especulares e hachura. Um anel de varredura com marcas de escala serve de halo.

Estados: `idle`, `hover/focus`, `open`, `speaking` (barras na viseira ~1.4s ao apresentar
uma resposta), `minimized`. **Não há estado de carregamento**: não existe serviço de
assistente; as respostas são texto escrito à mão por contexto
(`components/guardian/guardian-content.ts`) e o painel diz isso.

**Limitação assumida:** é uma ilustração vectorial animada, não um modelo 3D. Para um
Guardião 3D real é preciso um `.glb` com rig facial (olhos/viseira) e licença de uso;
a integração prevista é carregamento diferido só no herói, com este SVG como fallback.

## 7. Nunca

Cor crua em componente; `!important`; segundo acento; animar `box-shadow`/`filter` em loop;
perder `:focus-visible`; dado ilustrativo sem rótulo; promessa que o código não cumpre.
