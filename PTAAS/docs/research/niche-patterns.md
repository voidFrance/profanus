# Sistema do nicho — PTaaS / AppSec (coleta 2026-11-28)

Capturas em `docs/research/`: `intruder.io.png`, `cobalt.io.png`, `snyk.io.png`,
`semgrep.dev.png`. Complemento: thinkUI (`find_ui_references`) e magicui (`searchRegistryItems`).

## 1. O que se repete no nicho

| padrão | evidência | decisão |
|---|---|---|
| **O produto aparece no herói** | Intruder mostra dashboard + "New pentest" wizard; Snyk mostra `app.snyk.io/evo/targets` num frame de browser | adoptar: frame de consola real à direita do herói |
| **Uma promessa + 2 CTAs** (self-serve + venda) | Intruder "Try for free / Book a demo"; Semgrep "Book a demo / Try for free" | adoptar: `Pedir varredura` + `Ver relatório de exemplo` |
| **Severidade é a cor** (crítica/alta/média/baixa) | Intruder (chips por achado), Snyk | adoptar: só severidade usa cor semântica |
| **Métricas que decidem** | Snyk "Targets at risk / Running scans"; Intruder "Findings 130 / Issues 34 / Critical & high 8" | adoptar: 3 números acionáveis no dashboard, zero vaidade |
| **Escuro dominante** (navy/preto) | Intruder #071955, Cobalt #000D2B, Snyk #000 | adoptar: void #050506 |
| **Tipografia grande e simples** | todos | adoptar: Geist + uma serifa editorial (diferencial) |
| **Prova de confiança no topo** | Intruder G2/Gartner 4.8 | rejeitar no MVP: não temos reviews; usar "posse validada" como prova real |
| **Imagem dramática de fundo** | Cobalt | rejeitar: pesa e não prova nada; usamos esfera halftone reativa |
| **Gradiente colorido como acento** | Snyk | rejeitar: viola acento único |
| **Formulário de email no herói** | Semgrep | rejeitar: o produto começa com posse de alvo, não newsletter |

## 2. Arquitectura de página que o nicho valida

1. Herói: promessa + CTA + produto visível.
2. Prova concreta: um achado real (pedido/resposta/impacto/correcção).
3. Como funciona: 3 passos.
4. Cobertura/limites: o que é testado e o que não é.
5. Planos.
6. Perguntas.
7. Footer mínimo.

Sem ticker, sem índice lateral, sem estatísticas de vaidade, sem códigos internos (`E0–E5`) na
interface. Detalhe técnico vive no achado e no `.md`.

## 3. Consola (o que aprendemos)

- Cabeçalho: título + uma linha + acção primária à direita (Snyk "New target").
- Lista de alvos com estado e último run; não com 6 colunas.
- Métricas no topo: alvos em risco, varreduras a correr, achados críticos.
- Detalhe: evidência em painéis lado a lado (request | response), com severidade e correcção.
- Uma acção por linha ("Abrir"), filtros só de estado/severidade.

## 4. Movimento (mantido, sem matar animações)

Do inventário magicui/thinkUI, ficam apenas os que orientam:
- **esfera halftone** no herói (ambiente, reage ao ponteiro);
- **glare sweep** no botão primário;
- **magnetic hover** em botões (ponteiro fino);
- **reveal** com translate/blur na entrada de secções;
- **tabs** no cartão de exemplo;
- **parallax/float** do frame de consola no herói (novo, do nicho Snyk);
- **transições de tabela** no console (sweep na linha, sem loop).

Saem: marquee, rail de progresso, count-up decorativo, animações em loop no console.

## 5. Fonte por decisão

- Intruder → produto no herói + chips de severidade + wizard de scope.
- Snyk → frame de browser com a app + métricas acionáveis + CTA "New target".
- Cobalt → contraste escuro e tipografia fina em títulos grandes.
- Semgrep → clareza do "o que é" em uma frase, CTA duplo.
- magicui/thinkUI → vocabulário de movimento e micro-estados (não layout).
