# Profanus — lançamento no Twitter/X

Cada bloco abaixo foi medido (limite 280). Fonte dos números: `docs/BENCH.md`, commit `450f7ea`, 29/11/2026.

## A. Post único (261 caracteres) — o post

Scanner entrega lista. Pentest entrega prova.
No Profanus, todo achado leva pedido, resposta, um irmão que difere e um controlo — e é reexecutado antes de sair. Controlo passou? O achado cai.
19 achados. 0 falsos positivos.
A superfície muda. A prova acompanha.

## B. Post único, alternativa (225) — mais provocativa

Todo mundo lançou um scanner. Eu lancei o contrário.
19 achados, 0 falsos positivos, 17 de 17 classes — porque nenhum achado sai sem testemunho reexecutado (2/2 no alvo, 0/2 no controlo).
A superfície muda. A prova acompanha.

## C. Post único, alternativa (225) — a tese anti-falso-positivo

O falso positivo que mata a sua marca não é o bug que não existe. É o "existe, mas não interessa".
No Profanus, achado sem controlo que falha não é achado. 19 achados, 0 falsos positivos.
A superfície muda. A prova acompanha.

## D. Thread de 10 (todos ≤280)

**1/** (168)
Todo pentest termina igual: 40 páginas, 3 "críticos" que ninguém reproduz, e um termo pra assinar que leu.
Construí o oposto. O produto não é o relatório — é a prova. 🧵

**2/** (191)
O falso positivo que mata a sua marca não é o bug que não existe.
É o que existe e não interessa: header ausente, cookie de analytics, ACAO:* que o browser ignora, CVE acusado só pela versão.

**3/** (214)
No Profanus, achado só nasce com 4 coisas:
→ o pedido
→ a agulha
→ o pedido irmão que difere
→ o controlo que falha
Antes de entregar, o motor reexecuta: 2/2 no alvo, 0/2 no controlo. Controlo passou? O achado cai.

**4/** (244)
Medido: 19 achados, 0 falsos positivos, 17 de 17 classes plantadas em laboratório.
Num alvo real (OWASP Juice Shop): 2 de 2 classes no âmbito, 0 FP — rótulo conferido no curl antes do motor rodar.
Número de marketing não roda. O meu roda no CI.

**5/** (205)
XSS só conta no contexto em que executa: html ≠ atributo ≠ dentro de script.
O XSS que só existe depois do JS vai a browser headless e só vira achado com call-back comprovado.
Sem call-back, não há achado.

**6/** (239)
Acesso se prova com duas contas: IDOR, BFLA, bypass 403, JWT, CSRF, GraphQL, mass assignment, reset, rate limit, enum — 10 classes, cada uma com marcador e um controlo.
O que não deu pra testar sai escrito: "Não testado". Não sai "Passou".

**7/** (200)
Cada achado sabe de onde vem: um grafo de 87 mil nós liga CVE → CWE 5.0 → OWASP WSTG → superfície de SaaS → fraqueza no HackerOne.
O relatório diz a família, o teste que reproduz e o bounty praticado.

**8/** (186)
Entrega é link, não anexo: posse por TXT/.well-known, portal sem conta, .md selado com sha256 + run_id.
Na rodada seguinte o portal mostra o diff: o que fechou, o que abriu, o que ficou.

**9/** (146)
Quem dispara o scan é operador, não cliente. Fila com prazo, agente prepara 95%, a mão assina.
E MCP: scan, deliver, diff, follow-up em uma frase.

**10/** (162)
O que fica de fora está escrito na página: sem engenharia social, sem DoS, sem mobile, sem rede interna.
n/d ≠ 0.
Profanus — a superfície muda, a prova acompanha.

## E. Mídia

- Post único: `docs/preview/hero-1440.png` (a janela de varredura do herói) ou um print do achado com
  pedido | resposta | controlo lado a lado.
- Thread: o cartão `19 · 0 · 17/17` no tweet 4 (os números só funcionam se forem visíveis).
- Sem imagem de "hacker de capuz". O produto é o print.

## F. Regras

- Os 19/0/17 são laboratório com rótulo nosso. Nunca escrever "19 falhas em clientes".
- "17/17" é classes plantadas; fora do âmbito é n/d, e dizer isso é o diferencial, não a fraqueza.
- Se pedirem benchmark: `python3 -m profanus bench`. Responder com o comando, não com adjetivo.
