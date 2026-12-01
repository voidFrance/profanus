# PROFANUS — DESIGN.md v3 (do zero)

> Substitui a v2 de 29/11/2026, que continua recuperável com
> `git show HEAD:DESIGN.md`. Este documento é a fonte de verdade para
> identidade, tokens, motion, componentes e acessibilidade, da landing ao console.
> Ainda não está espelhado em `PTAAS/app/design/tokens.json`; isso é o passo 1 da
> implementação (seção 11).

---

## 0. Como ler

Cada decisão tem um motivo ligado ao produto. Onde o motivo não existe, a regra
não existe. Se uma tela pede algo que este documento proíbe, a tela muda, não o
documento. Exceções entram aqui com data e dono.

---

## 1. Direção: a prova é o objeto

O Profanus vende uma coisa que a maioria dos scanners não entrega: o cliente lê
o pedido que saiu, a resposta que voltou, e um selo que prova que o registro não
foi alterado. A interface inteira é, portanto, um **caderno de evidências**. A
unidade visual do produto é o **registro**: um achado com pedido, resposta,
impacto, correção e selo. Tudo que aparece na tela é um registro, um campo de
registro ou a ação sobre um registro.

**A peça memorável é a cadeia de prova** (seção 7): um diagrama vetorial que
mostra posse → pedido → resposta → selo, desenhado uma vez na chegada. É a única
coisa na landing que não existe em nenhum template.

### 1.1 O que esta direção recusa

Estas escolhas são comuns em produtos do tipo e foram descartadas de propósito:

- Fundo creme com serifa de display e acento terracota.
- Preto com um único verde ácido ou vermelho neon como "identidade".
- Gradiente de calor, metal ou "blob" como decoração solta. Gradiente só se a
  luz, o calor ou o metal forem reais no assunto. Aqui, nenhum é.
- Cards iguais, arredondados, com sombra cinza difusa em grade.
- Eyebrow em caixa-alta acima de todo título. Labels em caixa-alta, em geral.
- Metadados separados por ponto médio (`A · B · C`) e rótulos `PALAVRA — trecho`.
- Setinha `→` no fim de todo link e botão.
- Numeração `01 / 02 / 03` em blocos que não são sequência.
- Logos de empresas sem confirmação de uso de marca. Cada logo da faixa
  "Quem acreditou primeiro" é de um primeiro cliente real, com autorização
  registrada (seção 12).
- Uma palavra do título destacada em cor ou itálico.

### 1.2 Referências de método (não de visual)

- Pentest reports de empresas de auditoria: a ordem é achado, evidência, correção.
- Terminais de depuração e logs de servidor: dado tabular, sem ornamento.
- Cadernos de laboratório: cada registro tem data, origem e assinatura.

---

## 2. Cor

Cinco valores base, nomeados pelo que são, não pelo que parecem. Todo contraste
abaixo foi calculado pela fórmula WCAG 2.x sobre o fundo indicado.

| Token | Hex | Papel |
| --- | --- | --- |
| `carvao` | `#101113` | fundo da página |
| `grafite` | `#1A1C20` | superfície de registro, tabela, painel |
| `cinza-fita` | `#2A2D33` | borda de 1px, divisor |
| `osso` | `#E9E6DD` | texto principal |
| `cinza-cabo` | `#8A8F99` | texto secundário, metadado |
| `ambar-fosforo` | `#F2A93B` | **o único acento**: ação, prova, foco, seleção |

Cor semântica, sempre acompanhada de texto (nunca cor sozinha):

| Token | Hex | Uso |
| --- | --- | --- |
| `sev-critica` | `#FF6B6B` | severidade crítica |
| `sev-alta` | `#F0884A` | severidade alta |
| `sev-media` | `#E9C46A` | severidade média |
| `sev-baixa` | `#8FB8DE` | severidade baixa |
| `ok` | `#7BD389` | verificado, saída 0 |
| `erro` | `#FF6B6B` | falha de execução (reusa `sev-critica`; a cor não é a única pista) |

### 2.1 Contraste medido

| Par | Razão | Veredito |
| --- | --- | --- |
| `osso` sobre `carvao` | 15,14:1 | AA e AAA |
| `osso` sobre `grafite` | 13,67:1 | AA e AAA |
| `cinza-cabo` sobre `carvao` | 5,82:1 | AA (texto normal) |
| `cinza-cabo` sobre `grafite` | 5,26:1 | AA (texto normal) |
| `ambar-fosforo` sobre `carvao` | 9,46:1 | AA e AAA |
| `carvao` sobre `ambar-fosforo` (botão) | 9,46:1 | AA e AAA |
| `sev-critica` sobre `carvao` | 6,81:1 | AA |
| `ok` sobre `carvao` | 10,36:1 | AA e AAA |
| `#5E636C` sobre `carvao` | 3,13:1 | **reprova** para texto. Não usar para texto. |

### 2.2 Regras de cor

- O acento aparece em no máximo três lugares por tela: a ação primária, o foco
  e a seleção. Se a tela tem mais, uma delas perde.
- Fundo sem gradiente. Profundidade vem de uma linha de 1px e de uma troca de
  superfície (`carvao` para `grafite`), não de sombra.
- Nenhuma cor fora da tabela. Código que precisa de outra cor abre uma exceção
  aqui antes.

---

## 3. Tipografia

Duas famílias, claramente distintas:

- **Martian Mono** (Google Fonts, eixo de largura `wdth` e de peso). Títulos,
  dados, hashes, identificadores, botões, labels. O eixo de largura permite
  títulos condensados sem trocar de família, e isso é o tratamento de tipo que
  carrega a identidade.
- **IBM Plex Sans** (Google Fonts). Só para prosa de leitura longa: documentação,
  explicação de achado, texto de FAQ.

Mono nos títulos é uma escolha pela matéria: o produto mostra hashes, caminhos e
respostas HTTP, e o tipo mono é o formato desse conteúdo. Não é um enfeite de
"tech".

### 3.1 Escala

| Papel | Família | Tamanho | Altura de linha | Peso | Largura | Tracking |
| --- | --- | --- | --- | --- | --- | --- |
| Display (hero) | Martian Mono | `clamp(2.5rem, 5.2vw, 4.25rem)` | 1.02 | 600 | `wdth` 82 | `-0.02em` |
| Título de seção | Martian Mono | `clamp(1.75rem, 3vw, 2.5rem)` | 1.1 | 600 | `wdth` 88 | `-0.01em` |
| Título de painel | Martian Mono | 1.25rem | 1.25 | 600 | 100 | 0 |
| Corpo de interface | Martian Mono | 0.9375rem | 1.5 | 400 | 100 | 0 |
| Dado tabular | Martian Mono | 0.875rem | 1.4 | 400 | 100 | 0, `tabular-nums` |
| Prosa longa | IBM Plex Sans | 1.0625rem | 1.65 | 400 | — | 0 |
| Metadado | Martian Mono | 0.75rem | 1.4 | 400 | 100 | `0.01em` |

Regras:

- Prosa com Plex Sans fica em até 72 caracteres por linha. Interface em mono
  pode passar, mas nenhum parágrafo passa de 72.
- Labels em sentence case. Caixa-alta é proibida em rótulo e eyebrow.
- Números sempre `tabular-nums`. Coluna de valor alinha à direita.
- Um título não tem mais de uma ênfase. Nada de palavra destacada no meio da frase.

---

## 4. Layout e alinhamento

- **Alinhamento à esquerda** em todo texto com mais de uma linha. Centralizado só
  para um valor único e curto (um número de saldo, um código).
- **Grade de 12 colunas**, margem lateral de 16px no celular e 32px no desktop,
  largura máxima de 1200px. O conteúdo de registro ocupa 8 colunas; a coluna
  restante carrega o selo e os metadados. Essa divisão é a forma visível da
  ideia de "caderno": o texto à esquerda, a assinatura à direita.
- **Densidade de console** nas telas de operação (runs, achados, alvos): linha de
  tabela com 40px de altura no desktop, 56px no celular. Padding de célula 8px
  por 12px.
- **Espaçamento em escala de 4px**: 4, 8, 12, 16, 24, 32, 48, 64, 96.
- **Hero**: título e texto à esquerda, registro vivo à direita. No celular, o
  registro vai para baixo do texto, sem reduzir a fonte do título abaixo de 2.5rem.

---

## 5. Forma, borda e sombra

- **Raio**: 0 por padrão. 2px em código e blocos de evidência. 4px em campo de
  formulário. 6px máximo em diálogo. Nada acima de 6px no sistema inteiro.
- **Borda**: 1px `cinza-fita`. Superfície ativa ganha borda `ambar-fosforo` a 48%
  de opacidade.
- **Sombra**: não existe sombra difusa. A única sombra permitida é a dura,
  `4px 4px 0 0 cinza-fita`, usada em um elemento de cada vez (o selo em destaque).
- **Foco**: contorno de 2px `ambar-fosforo` com `outline-offset: 2px`. Nunca
  removido. Nunca só por cor.

---

## 6. Motion

### 6.1 Princípios

1. **Movimento responde a uma ação ou mostra uma mudança de estado.** Animação
   sem gatilho do usuário fica restrita ao momento de entrada da landing (seção 7).
2. **Teclado não anima.** Atalhos, troca de linha selecionada com seta,
   abertura de paleta de comandos: resposta instantânea. Esses gestos se repetem
   dezenas de vezes por dia.
3. **Só `transform` e `opacity`** em movimento contínuo ou de entrada/saída.
   Qualquer outra propriedade precisa de uma justificativa escrita no PR.
4. **Nunca `transition: all`.** Propriedades listadas explicitamente.
5. **Nunca animar a partir de `scale(0)`.** Entradas começam em `scale(0.96)` com
   `opacity: 0`.
6. **Saída mais rápida que a entrada.** Entrada 240ms, saída 180ms.

### 6.2 Tokens de movimento

| Token | Valor | Uso |
| --- | --- | --- |
| `--dur-micro` | 120ms | pressionar botão, mudança de cor de estado |
| `--dur-ui` | 180ms | hover, troca de aba, seleção de linha |
| `--dur-enter` | 240ms | dropdown, tooltip, toast |
| `--dur-panel` | 320ms | painel lateral, diálogo |
| `--dur-hero` | 1400ms | sequência total da entrada da landing (limite) |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | entrada e resposta a ação |
| `--ease-inout` | `cubic-bezier(0.77, 0, 0.175, 1)` | movimento na tela (painel que troca de posição) |
| `--ease-linear` | `linear` | só para desenho de traço e progresso contínuo |

Nenhum `ease-in` em interface. Nenhum `bounce`. A cadeia de prova não tem mola:
ela é factual, não lúdica.

### 6.3 Implementação

- Entrada de componente: CSS transition com `@starting-style` quando o alvo
  suportar; fallback com atributo `data-mounted`.
- Movimento que pode ser interrompido (painel, gaveta, toast): CSS transition,
  não keyframe. Keyframe reinicia do zero quando interrompido.
- Motion (biblioteca) só para o que CSS não expressa: `layoutId` entre telas,
  gestos de arrastar. Sabendo que layout animation roda na thread principal, não
  usar em tela que carrega dados.
- Pressionar botão: `transform: scale(0.97)` em `:active`, `--dur-micro`.
- Popover e tooltip: `transform-origin` vem do gatilho. Diálogo modal fica
  centralizado.

### 6.4 Desempenho

- Blur animado no máximo 8px, e só em caso de crossfade que precise de máscara.
- Canvas ASCII (se mantido, seção 7.3): pausa fora da viewport, sem alocação por
  frame, orçamento p95 de 1,2 ms por frame medido em celular médio. Sem medição,
  não sobe para produção.
- Nenhuma variável CSS animada em um pai com muitos filhos (estilo recalculado em
  toda a árvore a cada frame).
- Antes de dizer que uma animação está pronta: gravação de performance em um
  celular de faixa média, não só no notebook de desenvolvimento.

### 6.5 Coreografia

Cada tela ou seção tem um **lead** (o que o usuário precisa notar), **support**
(o que acompanha) e **static** (o que não se mexe).

Entrada da landing, uma única sequência:

| Elemento | Papel | Início | Duração | Movimento | Relação |
| --- | --- | --- | --- | --- | --- |
| Título | Lead | 0 | 600ms | opacidade e 12px de subida | — |
| Texto de apoio | Support | 120ms | 500ms | opacidade e 8px | sobrepõe o título |
| CTA primária | Support | 200ms | 400ms | opacidade | sobrepõe o texto |
| Registro (selo e linhas) | Lead secundário | 240ms | 800ms | linhas se escrevem (seção 7.2) | junto com o título |
| Fundo, grade, divisores | Static | — | — | nenhum | — |

- **Um só container com entrada.** O registro não anima a entrada do próprio
  cartão e também os campos dentro dele. Ou o cartão entra e os campos já estão
  lá, ou os campos entram e o cartão fica.
- **Sem stagger em console.** Tabela, lista de achados, menu, paleta: aparecem
  juntos, ou sem animação.
- **Nada bloqueia clique.** Quando o hero está em animação, a CTA já responde.

### 6.6 Interrupção

- Reenviar uma ação no meio da animação para a animação anterior e começa a nova
  do estado atual. Nunca empilha.
- Sair do hover no meio do hover-state reverte no mesmo tempo que levou para
  entrar, não em tempo fixo.
- Abrir dois painéis rápido: o segundo cancela o primeiro.

### 6.7 Movimento reduzido

Sob `prefers-reduced-motion: reduce`: sem deslocamento, sem desenho de traço, sem
sequência. Opacidade e mudança de cor continuam, porque ajudam a entender o que
mudou. A cadeia de prova aparece pronta.

### 6.8 Exceção registrada (30/11/2026)

O dono pediu mais movimento na landing e nas micro-interações. Fica afrouxado,
só nesses dois escopos (o console segue a §6.1 sem exceção):

- **Landing**: revelação por rolagem e movimento ambiente são permitidos, desde
  que cada efeito tenha um motivo (orientar, mostrar estado, ligar duas seções).
- **Componentes de UI**: indicador de aba desliza com mola (`layoutId`), polegar
  do toggle estica ao pressionar, traço de foco do campo desenha da esquerda,
  resposta do FAQ assenta 4px enquanto a caixa abre, painel de aba funde.
- Continua valendo: só `transform`/`opacity` (e `translate`/`scale`), nada de
  `transition: all`, teclado não anima, e tudo zera sob movimento reduzido.

**Adendo WebGL (30/11/2026).** Duas peças 3D, e só estas duas:

- **Landing, §7**: `components/landing/proof-stack-3d.tsx`. As quatro placas da
  cadeia de prova montam-se com a rolagem; o SVG da §7 é o fallback.
- **Console, dashboard**: `app/(app)/dashboard/_components/surface-map-scene.tsx`.
  Uma coluna por alvo, altura pela severidade máxima. Só gira por arrasto (±25°)
  e não tem entrada animada. Abaixo de 768px não monta, porque a lista de alvos
  já mostra o mesmo.

Regras para as duas:

- `frameloop="demand"`: só desenha quando a rolagem ou o ponteiro mudam, ou
  enquanto um valor ainda amortece.
- `dpr ≤ 1.5`, sem sombras, e não montam antes de estarem perto do ecrã.
- Luz de acento só no selo. As cores vêm dos tokens (`readToken`).
- Movimento reduzido mostra o estado final num único frame.
- Sem WebGL, ou se o contexto se perder, volta ao fallback em HTML ou SVG.

Fora destas duas peças, a §6.1 continua a valer no console.

---

## 7. A cadeia de prova (vetor animado)

### 7.1 Função

Mostra, em um diagrama só, o caminho que um achado percorre para virar prova:
posse confirmada, pedido enviado, resposta recebida, selo gerado. É a explicação
visual do produto e a peça que o diferencia.

### 7.2 Desenho

Quatro nós em linha, ligados por traços. Cada nó é um retângulo de 1px com
rótulo em Martian Mono, em sentence case:

```
[posse]──────[pedido]──────[resposta]──────[selo]
confirmada    GET /login    200 · 1,2 KB    sha-256 a3f1…
```

- Os traços são `<path>` em `currentColor`. O nó do `selo` usa `ambar-fosforo`,
  e é o único elemento do diagrama nessa cor.
- O `viewBox` tem largura fixa; o SVG escala com `max-width: 100%; height: auto`.
- A animação é **um desenho único** no carregamento: `stroke-dashoffset` de
  `pathLength="1"` até 0, em 800ms, `--ease-inout`. Cada traço começa 160ms
  depois do anterior. Essa propriedade pinta a cada frame (não é composta), então
  o custo é medido no celular antes de sair; se custar, o desenho vira um
  `opacity` por segmento, que é composto.
- Após o desenho, nada se move.

### 7.3 Canvas ASCII (opcional)

A esfera de caracteres do hero atual é a única peça ornamental que sobrevive,
com duas condições: (a) ela não concorre com a cadeia de prova na mesma dobra da
tela, e (b) passa no orçamento de 6.4. Se falhar, sai. Decisão do dono.

### 7.4 Acessibilidade do diagrama

`<figure>` com `<figcaption>` que diz o que o diagrama prova ("Um achado só
existe com pedido, resposta e selo"). O `<svg>` tem `role="img"` e `aria-label`
com a mesma frase. Nenhum `<script>` ou `<style>` dentro do SVG.

---

## 8. Componentes

Cada componente tem todos os estados. Estado sem definição não é entregue.

### 8.1 Botão

| Estado | Visual |
| --- | --- |
| Repouso | fundo `ambar-fosforo`, texto `carvao`, borda 0 |
| Hover | fundo `#FFB952` (clareia 6%), sem mudança de forma |
| Pressionado | `scale(0.97)`, `--dur-micro` |
| Foco | contorno 2px `ambar-fosforo`, offset 2px |
| Selecionado | não se aplica |
| Desabilitado | fundo `cinza-fita`, texto `cinza-cabo`, sem hover |
| Carregando | rótulo troca para o verbo no gerúndio ("Iniciando varredura"), largura fixa, sem spinner decorativo |
| Erro | não se aplica ao botão; o erro aparece no campo ou na área |

Botão secundário: borda 1px `cinza-fita`, texto `osso`. Hover muda borda para
`ambar-fosforo` a 48%. Uma CTA primária por tela.

### 8.2 Linha de tabela (runs e achados)

| Estado | Visual |
| --- | --- |
| Repouso | fundo `carvao`, borda inferior 1px `cinza-fita` |
| Hover | fundo `grafite` |
| Selecionada | fundo `ambar-fosforo` a 8%, barra esquerda 2px `ambar-fosforo` |
| Foco (teclado) | contorno 2px `ambar-fosforo` dentro da linha |
| Vazia | ver 8.7 |
| Carregando | skeleton com as mesmas colunas, sem brilho em loop |

Severidade é um texto de três letras no chip e a cor no fundo do chip. A cor
sozinha não diz a severidade.

### 8.3 Registro de achado

Estrutura fixa, de cima para baixo: título do achado, uma linha de impacto,
bloco de evidência (pedido e resposta em mono, com quebra de linha preservada),
correção, selo. A evidência começa aberta. O detalhe técnico (CWE, CVE, versão
corrigida) fica em um bloco recolhível "ver detalhes técnicos".

Expandir e recolher o bloco é uma ação do usuário, então pode animar: altura
com `grid-template-rows` de 0fr para 1fr, `--dur-panel`. Escreve-se o estado final
no `aria-expanded`.

### 8.4 Campo de formulário

Borda 1px `cinza-fita`, raio 4px, fundo `grafite`. Foco: borda `ambar-fosforo`
e contorno 2px. Erro: borda `sev-critica`, texto de erro abaixo do campo com a
causa ("Domínio sem registro TXT. Adicione o valor e confirme.", nunca "Erro
inválido"). Label sempre visível; placeholder nunca é label.

### 8.5 Selo

Bloco de hash com `sha-256` truncado e botão "copiar". Estados: `verificado`
(texto `ok`), `pendente` (texto `cinza-cabo`), `divergente` (texto `sev-critica`,
com a frase "o registro mudou desde o selo"). Sombra dura `4px 4px 0` só nesse
componente, e só quando o selo está verificado.

### 8.6 Diálogo

Centralizado, raio 6px, `--dur-panel`, `transform-origin: center`. Foco vai para
o primeiro campo ou para o botão de cancelar em ação destrutiva. Escape fecha.

### 8.7 Estado vazio

Diz o que está faltando e o que fazer, em uma frase, com uma ação. Sem ilustração
genérica.

- Runs vazio: "Nenhuma varredura ainda. Confirme a posse de um alvo para iniciar."
  Ação: "Adicionar alvo".

### 8.8 Estado de erro

Diz o que aconteceu, em voz da interface, e o que fazer. Sem pedir desculpas.

- Ruim: "Ops, algo deu errado."
- Bom: "A verificação falhou porque o alvo não respondeu em 30 segundos. Tente de
  novo ou troque o endereço."

---

## 9. Escrita

- **Verbo no imperativo ou na primeira pessoa do produto, com o resultado
  nomeado.** "Iniciar varredura" leva a "Varredura iniciada". O mesmo nome atravessa
  o fluxo.
- **Sem ponto médio, sem travessão como rótulo, sem seta.**
- **Sem adjetivo de marketing.** "Robusto", "poderoso", "completo" saem.
- **Sem exclamação.**
- **Números com unidade**: "4,2 s", "1,2 KB", "2 de 3 provas".
- **Termo técnico só quando ele é a informação.** "Pedido", "resposta" e "selo"
  são os termos do produto. CWE e CVE ficam no detalhe, não no título.
- **Português de Brasil**, tratamento "você" na interface.

---

## 10. Acessibilidade e responsividade

Piso de qualidade, não um recurso de polimento:

- Contraste conforme a seção 2.1. Texto secundário nunca usa `#5E636C`.
- Foco visível em todo elemento interativo, sem exceção.
- Alvo de toque mínimo de 24×24px (WCAG 2.2, critério 2.5.8), 44×44px em ação
  primária no celular.
- Cor nunca é a única informação: severidade, estado e erro têm texto.
- `prefers-reduced-motion` respeitado em toda animação (seção 6.7).
- Layout testado em 390px (celular) e 1440px (desktop). Sem rolagem horizontal
  da página. Tabela vira lista abaixo de 640px.
- Landmarks: `header`, `nav`, `main`, `footer`. Um `h1` por página.

---

## 11. Implementação e verificação

### 11.1 Passos, em ordem

1. Criar `PTAAS/app/design/tokens.json` com os valores das seções 2, 3, 5 e 6 e
   apontá-lo para este documento. Substituir o `PTAAS/app/design/DESIGN.md`
   (que hoje aponta para a v2) por um ponteiro para a raiz.
2. Trocar as fontes em `app/layout.tsx` por Martian Mono e IBM Plex Sans via
   `next/font/google`, com o eixo `wdth` habilitado. Confirmar no build que
   o eixo chega ao CSS.
3. Definir os tokens em `app/globals.css` com `@theme`, e remover `font-sans`
   do `body`.
4. Aplicar a cadeia de prova (seção 7) no hero. Medir o desenho no celular antes
   de aceitar.
5. Manter a faixa de logos da landing. Antes de publicar, registrar a autorização
   de uso de marca de cada empresa listada em `clients.ts`.
6. Aplicar os componentes da seção 8, com todos os estados.
7. Reescrever os textos de interface segundo a seção 9.

### 11.2 Verificação antes de dizer que está pronto

- Typecheck e testes existentes (`npm run typecheck`, `npm test`).
- Contraste: script que lê `tokens.json` e reprova qualquer par de texto abaixo de
  4,5:1. Este documento não substitui o script.
- Capturas em 390 e 1440 com `scripts/previews.mjs`, em tema escuro (único tema).
- Gravação de performance da entrada do hero em celular de faixa média.
- Navegação só por teclado no fluxo de criar alvo e abrir achado.
- Mesmo fluxo com `prefers-reduced-motion` ativo.

O que não foi verificado fica listado no relatório de entrega, com o motivo.

---

## 12. Decisões que dependem do dono

1. **Logos de clientes**: decidido pelo dono em 29/11/2026. A faixa fica, porque
   são os primeiros clientes, fechados fora do sistema. Pendência: a autorização
   de uso de marca de cada empresa precisa estar registrada no repositório antes
   de publicar.
2. **Canvas ASCII**: manter como peça secundária se passar no orçamento (7.3), ou
   sair de vez.
3. **Idioma dos rótulos técnicos**: "selo" como nome do hash no produto. Confirmar
   antes de aparecer em documentação pública.
4. **Tema claro**: este documento define só o tema escuro. Um tema claro, se
   existir, precisa de seção própria; não é derivado automaticamente.

---

## 13. Histórico

- **v3 (escrita do zero)**: direção "a prova é o objeto", ambar-fosforo como único
  acento, Martian Mono e IBM Plex Sans, cadeia de prova como peça central,
  motion restrito a uma sequência de entrada e a ações do usuário.
- **v2 (29/11/2026)**: terminal-editorial, carmesim como acento. Recuperável em
  `git show HEAD:DESIGN.md`.
