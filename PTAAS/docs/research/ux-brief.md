# Brief de UX — Profanus (original)

Data: 2026-11-28. Objetivo: frontend focado em UX, com identidade Profanus própria.

## 0. Limite do trabalho

Estudamos padrões de UX de sites do nicho (estrutura, hierarquia de CTA, densidade, ritmo).
Não reproduzimos código, textos, imagens, fontes proprietárias ou layouts específicos de
terceiros. Cada decisão visual sai da paleta, dos tokens e do copy do Profanus.

## 1. Padrões de UX que adotamos (genéricos, não proprietários)

1. **Uma promessa, uma ação principal.** Cada página responde a uma pergunta do visitante e
   tem uma CTA primária. A secundária é textual.
2. **Prova antes de promessa.** Um achado real (pedido, resposta, impacto, correção) vem antes
   de qualquer lista de funcionalidades.
3. **Estrutura de secções previsível.** Promessa → prova → como funciona → o que fica de fora
   → planos → perguntas → rodapé. Uma pergunta por secção.
4. **Navegação mínima.** Duas ligações e duas ações no topo. O console tem o próprio menu.
5. **Densidade controlada.** Cada bloco tem no máximo três elementos: título, uma linha de
   apoio e conteúdo.
6. **Honestidade explícita.** Mostrar o que não é testado (cobertura) aumenta a confiança.
7. **Estados completos.** Carregando, vazio, erro e sucesso em toda lista e formulário.

## 2. Regras de UX por superfície

### Landing
- O visitante entende o produto em 5 segundos: título, uma frase, uma CTA.
- O produto aparece no herói como consola real, não como ilustração decorativa.
- Preço só nos planos. Sem números de vaidade.
- FAQ com 4 a 6 perguntas reais.

### Login e registo
- Só o necessário: email, palavra-passe, uma ação. Sem menção a cookies.
- Erros em português claro, junto ao campo.
- Depois de entrar, o destino é o painel, não a landing.

### Console (painel, alvos, runs, achados)
- Cada tela responde a uma pergunta: "o que precisa de atenção agora?"
- O painel mostra três métricas acionáveis e a lista de alvos com severidade.
- Uma ação principal por tela (Novo alvo, Abrir run, Abrir achado).
- Filtros só por estado e severidade.
- Códigos internos (E0–E5, CWE, CVSS, IDs técnicos) ficam no detalhe e no `.md`.

### Achado (detalhe)
- Título e severidade no topo, evidência em dois painéis (pedido | resposta), correção abaixo.
- Ação de descarregar `.md` sempre visível.

### Planos e docs
- Três planos com diferença clara, uma CTA por cartão.
- Docs com quick start de quatro passos e exemplos reais.

## 3. Movimento (com contenção)

- Entrada de secção: translate + opacity (700 ms).
- Hover de botão: deslocamento de 1 px e reflexo, só com ponteiro fino.
- Esfera e frame de consola: ambiente no herói, parado com `prefers-reduced-motion`.
- Nada em loop no console. Nada que atrase a ação.

## 4. Critérios de aceitação

- Uma CTA primária visível acima da dobra em cada página pública.
- Nenhum texto técnico interno no topo de página.
- Contraste AA em todo o texto.
- Sem overflow horizontal a 390 px.
- Todas as ações têm estado de carregamento e de erro.
