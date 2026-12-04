# Prompt — brainstorm da hero do Profanus

> Como usar: abra o Claude dentro do repositório (`~/Projects/profanus`) para ele ler os arquivos citados,
> ou cole no claude.ai junto com o conteúdo de `PTAAS/app/PRODUCT.md` e `PTAAS/docs/LANCAMENTO.md`.
> O prompt é autossuficiente: nada dele depende desta conversa.

---

Você é diretor de criação e copywriter de produto, escrevendo em **português do Brasil**. Seu trabalho é
resolver a primeira tela de um site de segurança: a hero está poluída, o título e o subtítulo não dizem o
que o produto é, e o visitante sai sem saber o que ganha, quanto custa e como começa.

## 1 · O produto, em fatos (não invente nada além disto)

- **Profanus PTaaS**: teste de invasão (pentest) **operado** e entregue como serviço. O cliente pede;
  um operador humano roda o motor; o que sai é um relatório **assinado** (`sha256` do `.md` + `run_id` +
  horário).
- **Público**: desenvolvedor ou CTO de empresa pequena/média **sem time de AppSec**. O trabalho dele é
  saber o que está exposto no próprio site e corrigir. Cada achado tem de chegar pronto para colar num
  ticket, sem ele precisar aprender uma ferramenta de segurança. Ele lê em pt-BR.
- **Fluxo**: o cliente recebe um link de intake, registra o ativo e paga → prova a posse do domínio por
  registro TXT, `/.well-known/profanus.txt` ou meta tag → o operador roda a varredura → o relatório vai
  para o portal (aberto por **magic link, sem conta e sem senha**) e por e-mail → o cliente marca
  "corrigi" → pede re-teste → na rodada seguinte o portal mostra o **diff**: o que fechou, o que abriu,
  o que ficou.
- **Cada achado carrega**: severidade, CWE/CVE, endpoint, pedido e resposta, versão corrigida,
  confiança. Formatos: `.md`, JSON, SARIF.
- **Regras do produto**: posse comprovada antes de qualquer pedido; o cliente lê, o operador executa
  (não existe botão "iniciar teste" para o cliente); `n/d` onde não mediu — `n/d ≠ 0`.
- **Medido** (pode usar): 19 achados, 0 falsos positivos, 17 de 17 classes plantadas em laboratório;
  OWASP Juice Shop 2 de 2 classes no escopo, 0 falso positivo.
- **Fora de escopo, escrito na página**: engenharia social/phishing, DoS, mobile/firmware, rede interna.
- **Preços reais**: Essencial R$ 250/mês (5 alvos, varredura semanal) · Contínuo R$ 650/mês (20 alvos,
  diária) · Operado a partir de R$ 1.850/mês (100 alvos) · Enterprise sob consulta.

## 2 · O que a página diz hoje (não repita estas frases)

```
eyebrow   PENTEST OPERADO, COM PROVA
H1        NÃO DEIXE A INSEGURANÇA
          DEFINIR SEU SISTEMA
sub       Você aponta o domínio e prova a posse por DNS. O operador roda a varredura,
          e cada falha volta com o pedido, a resposta e o hash — pronto para colar no ticket.
CTA       Pedir varredura   ·   Ver um relatório de exemplo
preço     a partir de R$ 250/mês · 5 alvos · varredura semanal · relatório assinado
```

Já foram usadas e **falharam** (não proponha variações próximas):
"A superfície muda. A prova acompanha." · "Verificação contínua da superfície de ataque…" ·
"Posse primeiro." · "Faça você mesmo seu pentest".

## 3 · O problema, nas palavras de quem viu

- Cliente leigo, olhando a página no desktop: *"o título e o subtítulo estão confusos, a promessa do site
  não está muito clara."*
- O mesmo cliente, quando perguntado sobre preço: *"não sei dizer porque não conheço o processo, gastos e
  afins."*
- Medição feita na hero antiga: as palavras **site, aplicação, sistema, domínio, vulnerável, exposto,
  atacante** apareciam **0 vezes**; já **alvo** aparecia 9 e **achado** 4. A hero falava a língua do
  fornecedor, não a de quem compra.

## 4 · Restrições duras

- Tudo em **pt-BR**, caixa alta no H1, tom técnico e direto (nada de humor de agência).
- O H1 é um **painel de partidas (split-flap)**: no desktop são **duas linhas de no máximo 23
  caracteres cada** (a letra é dimensionada pela linha mais longa — acima disso a manchete perde corpo).
  Se precisar de três linhas, diga como fica no mobile.
- Toda afirmação precisa de prova real, das listadas no item 1. **Proibido** inventar métrica, benchmark,
  depoimento, número de clientes, certificação ou "zero falso positivo".
- O produto é **operado**: não venda autosserviço nem "faça você mesmo".
- Palavras banidas: superfície de ataque, verificação contínua, solução, plataforma, potencialize,
  transforme, jornada, insights, empodere, visibilidade, all-in-one, ponta a ponta, próximo nível.

## 5 · Leia antes de escrever (se estiver no repositório)

`PTAAS/app/PRODUCT.md` · `PTAAS/docs/LANCAMENTO.md` · `PTAAS/docs/RESEARCH-ANTI-FP.md` ·
`PTAAS/app/components/landing/hero.tsx` · `hero-headline.tsx` · `how-it-works.tsx` ·
`PTAAS/app/app/precos/plans.ts`

## 6 · O que entregar

**A · 15 H1 curtos** (duas linhas, ≤ 23 caracteres por linha), cada um etiquetado com a estratégia em
três palavras. Use estratégias **diferentes** entre si, por exemplo: o inimigo (o PDF que ninguém
reproduz), a rotina (toda semana), a consequência (antes que alguém explore), o artefato (o hash que
sela), a recusa (o que não fazemos), o número medido, a comparação (scanner entrega lista, pentest
entrega prova), a pergunta que o cliente já faz.

**B · 5 conjuntos completos** — eyebrow, H1, subtítulo (≤ 30 palavras), CTA e linha de preço. Para cada
um: a frase que o visitante diria ao sair ("ah, então isso é…"), o que ele ganha, e **o que ele perde**
(toda escolha tem custo — diga qual).

**C · A melhor ideia em três formatos**: desktop (2 linhas), mobile (3 linhas) e o subtítulo.

**D · Autocrítica**: qual dos 5 conjuntos você mataria, e por quê. Qual frase você não consegue provar
com o que está no item 1.

## 7 · Como você será julgado

1. Um dev que nunca ouviu falar do Profanus entende em **5 segundos** o que é e para quem.
2. Se ele só ler o H1 e sair, ele ainda sabe o que é isto?
3. A frase é algo que ele **repetiria para o chefe** sem enfeite.
4. Diferencia de scanner e de consultoria: prova + operador humano.
5. Nada prometido além do que foi medido.
