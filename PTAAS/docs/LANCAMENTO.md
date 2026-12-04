# Profanus — texto de lançamento (PTaaS)

Base factual: `docs/BENCH.md`, `docs/RESEARCH-ANTI-FP.md`, `engine/README.md`, `docs/PLANO-OPERACAO.md`,
`profanus-kb` (grafo 87k nós), `app/components/landing/coverage.tsx` e `plans.tsx`.
Nada aqui é inventado; o que não foi medido está marcado como n/d.

---

## 1. Post principal (LinkedIn / blog)

**A superfície muda. A prova acompanha.**

Todo pentest que você já contratou termina igual: um PDF de 40 páginas, três "críticos" que ninguém
consegue reproduzir na segunda-feira, e um termo para o cliente assinar dizendo que leu.

Eu cansei disso e construí o **Profanus**: um PTaaS onde o produto não é o relatório — é a **prova**.

O que ele faz, em tópicos:

**1. Nenhuma falha existe sem testemunho.**
→ um achado só nasce com quatro coisas: o pedido, a agulha, o pedido irmão que difere e o controlo que falha.
→ antes de entregar, o motor reexecuta o testemunho contra uma resposta fresca: **2/2 no alvo, 0/2 no controlo**. Se o controlo passar, o achado cai.
→ medido: **19 achados, 0 falsos positivos, 17 de 17 classes** plantadas em laboratório (precision e recall 1,0 — e isso é portão de CI, não slide). Num alvo real, OWASP Juice Shop: **2 de 2 classes no âmbito, 0 falso positivo**, com o rótulo verificado no `curl` antes de o motor rodar.

**2. XSS só conta no contexto em que executa.**
→ reflexo verbatim em HTML não é a mesma falha que reflexo dentro de atributo ou dentro de `<script>`. O motor prova o contexto.
→ o XSS que só existe depois do JavaScript vai a browser headless e só vira achado com **call-back comprovado**. Sem call-back, não há achado.

**3. Acesso se prova com duas contas.**
→ IDOR, BFLA, bypass de 403, JWT, CSRF, GraphQL, mass assignment, reset de senha, rate limit, enumeração: **10 classes**, cada uma com marcador por conta e um controlo que é a própria conta pedindo o próprio recurso.
→ o que não deu para testar aparece escrito: **"Não testado: precisa de 2 contas com marcador."** Não aparece "Passou".

**4. O falso positivo que mata a marca não é o "não existe". É o "existe, mas não interessa".**
→ header ausente, cookie de analytics, `ACAO:*` que o browser ignora, CVE de dependência acusado só por número de versão.
→ por isso o motor separa confiança de severidade e escreve **n/d** onde não mediu. Porque **n/d ≠ 0**, e relatório que transforma silêncio em "limpo" é o pior tipo de falso negativo: o invisível.

**5. Cada achado sabe de que família é, qual teste o pega e quanto isso paga.**
→ um grafo de **87 mil nós** liga CVE → CWE 5.0 → OWASP WSTG → superfície de SaaS (pagamento, cupom, convite, tenant, webhook) → tipo de fraqueza no HackerOne e o bounty praticado.
→ o relatório não diz "tem um bug aí". Diz qual é a família, qual teste reproduce e o que o mercado paga por ela.

**6. A entrega é um link, não um anexo.**
→ posse do alvo primeiro: registro TXT no DNS ou `.well-known`. Sem prova de posse, nenhum pacote sai.
→ o cliente abre `/p/<token>` **sem criar conta**. Lê o achado, baixa o `.md`, marca "corrigi".
→ o relatório vai selado com **sha256 do conteúdo + run_id + horário**: o cliente confere que ninguém editou depois da entrega. É a diferença entre um PDF e uma evidência.
→ na rodada seguinte o portal mostra o **diff**: o que fechou, o que abriu, o que ficou. É isso que faz o cliente voltar — ele vê o número descer.

**7. Quem dispara o scan sou eu.**
→ o cliente **pede**, entra na fila com prazo do plano. O agente prepara 95%; a mão assina o que sai.
→ sem "scanner laundering": ninguém gasta CPU alheia, ninguém faz 200 runs para achar uma coisa.
→ e o motor é operável por **MCP**: `scan`, `deliver`, `diff`, `follow-up` — uma frase, não doze comandos.

**E o que fica de fora** (a parte que ninguém escreve no post de lançamento):
× engenharia social, phishing e acesso físico
× exploração destrutiva, negação de serviço e força bruta sustentada
× engenharia reversa de binários, mobile e firmware
× rede interna — e qualquer alvo sem posse comprovada

Números medidos em 29/11/2026, motor no commit `450f7ea`, laboratórios com rótulo nosso **e** um alvo real com rótulo conferido à mão. Tudo reproduzível com `python3 -m profanus bench`. Número de marketing que ninguém roda é folclore — o meu roda no CI e falha o merge quando piora.

**Profanus. A superfície muda. A prova acompanha.**
→ pedir uma varredura · ver um relatório de exemplo

---

## 2. Versão curta (feed, uma tela)

**Todo mundo lançou um scanner. Eu lancei o contrário.**

Scanner entrega lista. Pentest entrega prova. O Profanus é um PTaaS onde cada achado carrega pedido,
resposta, o pedido irmão que difere e um controlo — e é reexecutado antes de sair. Se o controlo passar,
o achado cai.

→ 19 achados, 0 falsos positivos, 17 de 17 classes em laboratório
→ IDOR/BFLA só com 2 contas; XSS só no contexto em que executa; DOM XSS só com call-back
→ relatório selado com sha256, aberto por link, sem conta
→ diff entre rodadas: fechou, abriu, ficou
→ n/d onde não mediu. Porque n/d ≠ 0.

O que fica de fora está escrito na página: sem engenharia social, sem DoS, sem mobile, sem rede interna.
A superfície muda. A prova acompanha.

---

## 3. Thread (X)

1/ Todo pentest termina igual: PDF de 40 páginas, três "críticos" que ninguém reproduz, e um termo
   para assinar que leu. Eu construí o oposto. 🧵

2/ O produto não é o relatório. É a prova. Um achado só nasce no Profanus com 4 coisas: pedido, agulha,
   o pedido irmão que difere, e o controlo que falha.

3/ Antes de entregar, o motor reexecuta o testemunho numa resposta fresca: 2/2 no alvo, 0/2 no controlo.
   Controlo passou? O achado cai. Medido: 19 achados, 0 FP, 17/17 classes.

4/ XSS só conta no contexto em que executa (html ≠ atributo ≠ dentro de script). O que só existe depois do
   JS vai a browser headless e só vira achado com call-back. Sem call-back, não há achado.

5/ IDOR, BFLA, bypass 403, JWT, CSRF, GraphQL, mass assignment, reset, rate limit, enum: 10 classes com
   duas contas e marcador. O que não deu pra testar sai escrito: "Não testado". Não sai "Passou".

6/ O falso positivo que mata marca não é o inexistente. É o "existe, mas não interessa": header ausente,
   cookie de analytics, ACAO:* que o browser ignora. Confiança é eixo separado da severidade.

7/ Cada achado sabe de onde vem: 87 mil nós ligando CVE → CWE 5.0 → OWASP WSTG → superfície de SaaS →
   tipo de fraqueza no HackerOne. O relatório diz a família, o teste e o bounty praticado.

8/ Entrega: link, não anexo. Posse por TXT/.well-known, portal sem conta, .md selado com sha256 + run_id,
   e diff na rodada seguinte — fechou/abriu/ficou.

9/ Quem dispara o scan é operador, não cliente. Fila com prazo, agente preparando 95%, mão assinando.
   E MCP: scan/deliver/diff/follow-up em uma frase.

10/ O que fica de fora está na página: sem engenharia social, sem DoS, sem mobile, sem rede interna.
    n/d ≠ 0. Profanus — a superfície muda, a prova acompanha.

---

## 4. Ganchos alternativos (primeira linha decide tudo)

- "Parei de vender pentest. Comecei a vender prova."
- "Seu relatório de pentest não vale nada se o cliente não consegue conferir se você mexeu nele."
- "O falso positivo que mata a sua marca não é o bug que não existe. É o que existe e não interessa."
- "Scanner entrega lista. Pentest entrega prova. A maioria vende lista com capa de prova."
- "Fiz um pentest que o cliente abre por link, sem conta, e confere o hash do relatório. Ninguém pediu. Todo mundo precisa."

---

## 5. Ajuste na landing (o texto que já existe)

Manter a manchete — é boa e é da marca: **"A superfície muda. A prova acompanha."**

Trocar o subtítulo por categoria + promessa + recusa:

> **Pentest operado, com prova por achado.** Cada falha chega com pedido, resposta, controlo e o hash que
> sela o relatório. O cliente abre por link, sem conta. O que não foi testado está escrito.

Três provas para o herói (números, não adjetivos): `19 achados · 0 falsos positivos · 17/17 classes`.
CTA duplo, como o nicho valida: **Quero meu pentest** + **Ver relatório de exemplo**.

---

## 6. Regras de honestidade do texto (para não virar folclore)

- Os 19/0/17 são **laboratório com rótulo nosso**; o Juice Shop é o único alvo real e são 2 classes.
  Nunca escrever "19 falhas em clientes".
- "Precision 1,0" vale no âmbito medido (17 classes plantadas). Fora do âmbito: **n/d**.
- Benchmark reprodutível é o argumento mais forte e o mais raro: cite o comando.
- Preço e planos (Essencial/Contínuo/Operado) só se você quiser abrir o valor no post; a página já tem.
