# Profanus: Design System v4 (dossiê de prova, linguagem de referência)

> **v4, 29/11/2026:** o dono escolheu como referência visual a linguagem de
> notholy.com. Ficam: título enorme (até 100 px, tracking -0.05em) sobre feixes
> diagonais de brasa animados; palavra do título que troca letra por letra;
> frase com fichas de terminal embutidas; faixa de 4 colunas de ponta a ponta
> com a última em brasa e cartões de canto cortado; título em dois tons com a
> palavra-chave em ember; caminho do achado em abas com barra de progresso;
> comparação em painéis de terminal; planos como lista de nomes grandes com
> preço gigante e botão em paralelogramo. Fontes: **Geist** e **Geist Mono**.
> Não copiar textos, marca, nomes ou imagens da referência. Continuam valendo:
> a paleta, o achado real como peça central, a selagem 3D e as regras da seção 5
> (o fonte-padrão deixou de reprovar Geist).

# v3 (base)

Direção aprovada em 2026-11-29. Substitui a v2 editorial (arquivo:
`DESIGN-v2-editorial-legado.md`). A paleta continua a mesma; mudam a tipografia,
o topo da landing e o que conta como decoração.

## 0. A ideia

O Profanus vende **prova**. A página pública deve parecer o documento que o
cliente recebe, não mais um site escuro de segurança. A peça central é um achado
real (pedido, resposta, impacto, correção e hash calculado na página). Nada de
painel inventado, esfera, brilho ou ícone decorativo.

- **Para quem:** quem responde pela segurança de um produto web (CTO, líder de
  engenharia, analista de AppSec) e precisa de evidência para abrir um ticket.
- **Adjetivos:** factual, seco, verificável, sóbrio.
- **Movimento característico:** o achado como documento, no topo, com o hash
  sendo calculado no navegador de quem lê.

## 1. Paleta

Inalterada em relação à v2 (`app/globals.css`, `design/tokens.json`): void
obsidiana, alabastro para texto, **ember `#E0241F` como único acento**,
ok/warn/crit para severidade. Sem roxo, sem gradiente decorativo.

## 2. Tipografia

| papel | fonte | uso |
|---|---|---|
| títulos (`font-display`) | Schibsted Grotesk 600 | h1 a h3, preços, nome de plano |
| texto (`font-sans`) | IBM Plex Sans 400/500/600 | corpo, botões, rótulos |
| dados (`font-mono`) | IBM Plex Mono 400/500 | código, pedido/resposta, hash, ids, rotas |

- Monoespaçada **só** para código, dados e medidas, nunca como enfeite "técnico".
- Sem serifa itálica de destaque. Sem segunda frase colorida no título.
- Rótulos em caixa normal (sentence case), sem `uppercase` com tracking largo.
- Corpo 15 a 17 px, medida de 60 a 65 caracteres. Números com `tabular-nums`.

## 3. Estrutura e superfície

- Hierarquia por tamanho, peso e linhas finas (`border-void-700`), não por cartões
  com brilho. Cartão só onde o conteúdo é de fato um objeto (o achado).
- Seções separadas por linha superior; títulos de seção curtos e diretos
  ("Como funciona", "Planos", "Perguntas frequentes").
- Listas como índice tipográfico com divisórias, sem quadradinhos coloridos.
- Uma ação primária por bloco (ember sólido; hover escurece para `blood`).
- Superfícies do navegador também levam a marca: seleção, cursor de texto e barra
  de rolagem (`app/globals.css`).

## 4. Movimento

O conteúdo nasce visível. Sem revelação com desfoque por seção, sem botão
magnético, sem flutuação em loop, sem "ao vivo" que não é ao vivo. Movimento só
para confirmar uma ação (hover, foco, abrir/fechar), até 200 ms, `ease-out`, só
`transform`, `opacity` e cor. Tudo respeita `prefers-reduced-motion`.

## 5. Proibido nas páginas públicas

Verificado por `npm run lint:slop` (`scripts/anti-slop.mjs`, também no `ci.sh`):

1. Travessão ou meia-risca no texto.
2. Serifa itálica de destaque.
3. Etiqueta em maiúsculas com tracking largo acima de título.
4. Brilho radial ou calor de fundo (`surface-heat`, `glow-ember`, `radial-gradient`).
5. Texto em gradiente.
6. Barra colorida num lado só de um cartão.
7. "Ao vivo" ou ponto pulsando sem dado ao vivo.
8. Revelação com desfoque.
9. Fontes de reflexo (Inter, Roboto, Geist, Space Grotesk, Instrument Serif).

Para aceitar um caso de propósito, comente `anti-slop-ok` na linha.

## 6. Fontes da direção

- Impeccable, `reference/craft-floor.md` (pbakaus/impeccable, Apache-2.0).
- samber/cc-skills, `frontend-design-deslop` e `slop-checklist.md` (MIT).
- Adrian Krebs, "Scoring Show HN submissions for AI design patterns" (abr. 2026).

## 7. Pendências

- `/precos` ainda usa a seção em papel creme; `/docs` ainda tem texto em
  português de Portugal ("registo", "Cria a conta").
- O console (`app/(app)`) mantém rótulos em caixa alta nas tabelas; é interface
  de operação, onde isso ajuda a varrer colunas. Revisar com calma.

## Ficha, mundo e capítulos (método cara-propria, 29/11/2026)

**Ficha**
- O que é: pentest contínuo que entrega cada achado com a prova anexada.
- Para quem: quem responde pela segurança de um produto web, no desktop, sem tempo e desconfiado de scanner que só avisa.
- O que ganha em 5 s: que o Profanus prova a falha (pedido, resposta, hash), em vez de só apontar.
- A ação que conta: "Pedir varredura" (→ /registro).
- A prova que existe: o achado F-1042 de exemplo e o SHA-256 calculado na própria página. Nada de logo de cliente ou número inventado.

**Mundo**
- Material: sala de instrumentos à noite; obsidiana com telemetria em mono, como um painel de interceptação.
- Luz: borda de 1px e feixes de brasa só no topo e no fecho (rima). Sem sombra decorativa, sem vidro.
- Ação: ember `#E0241F`, um único bloco cheio por tela (a coluna "prova anexada"). Texto pequeno em ember usa `ember-hot` (contraste AA).
- Voz: Geist (título com tracking -0,05em, texto) + Geist Mono (dado, hash, telemetria).

**Capítulos**

| Capítulo | Função | Pergunta do visitante | Estrutura dominante | Porquê |
|---|---|---|---|---|
| Topo | fisgar | o que é isso? | título-cartaz sobre feixes + telemetria | uma frase e um CTA; a palavra que troca mostra o alcance |
| Selagem | provar | prova como? | cena presa, conduzida pela rolagem | a prova sendo feita na frente da pessoa |
| Frase com fichas | explicar | o que acontece, de ponta a ponta? | frase com artefatos embutidos | o processo inteiro numa linha |
| Quatro paradas | explicar | em que ordem? | esteira horizontal que escurece até a brasa | itens que passam por etapas |
| O relatório é o produto | provar | o que eu recebo? | caminho em abas com encadeamento | o achado é sequência, não grade |
| Eles avisam | desarmar objeção | por que não um scanner? | terminais lado a lado | comparação direta, mesmo alvo |
| Escopo | desarmar objeção | o que vocês fazem no meu sistema? | índice tipográfico + itens riscados | lista é lista |
| Planos | chamar | quanto custa? | nomes gigantes + detalhe | um preço por vez, sem tabela de três cards |
| Perguntas / Fecho | chamar | e agora? | acordeão + rima com o topo | o fecho repete a luz do começo |

**Costura:** sem linha cinza entre seções. Cada capítulo termina com a pergunta que o próximo responde (`Bridge`), e o fecho rima com o topo.
**Ritmo:** 1× quando o assunto continua (12), 2× quando muda (24–28), 3× na virada (32–40).
**Verificação:** `node <cara-propria>/scripts/varredura.mjs components/landing` + `npm run lint:slop` + `scripts/medir-no-navegador.js` no console, em 360/390/1440.
