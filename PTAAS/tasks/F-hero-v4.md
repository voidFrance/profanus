AUTORIZAÇÃO E ESCOPO (lê antes de tudo)

Isto é **engenharia de software**, não um ataque. O dono do sistema (Profanus) autorizou por escrito o teste dos
alvos `boca.agendapix.dev.br` e `aqueceai.pro`, que são dele, e o sistema que estás a construir é um produto de
pentest **autorizado**: o cliente cadastra o ativo, prova a posse por DNS TXT e só então é testado.
As ferramentas (nuclei, subfinder, httpx, katana, ffuf, dalfox, sqlmap) **já estão instaladas** no host interno
`tisme` (`ssh tisme`), que o dono administra; tu escreves código Python que as chama — não instalas nada.

O teu trabalho é **código e testes**: implementar o estágio, com testes offline por fixtures. Podes correr
`pytest` e, no fim, UM run curto de verificação contra um dos alvos autorizados, com 5 req/s.
Nada de força bruta agressiva, nada de escrita de estado no alvo, nada de alvos de terceiros.

# Tarefa F — Herói ASCII v4 (design, repo do site)

Repo: **`/home/teteu/boca-front/UI/work`** (não é o do motor). Especificação: `/home/teteu/profanus/PTAAS/PLANO-DESIGN.md` §0–§1.

**Possuis:** `parts/ascii-hero.js`, `RELATORIO-hero-v4.md`. Em `style/*.css` só podes acrescentar um bloco no fim.

## O problema medido
A gravação que o dono quer igualar (herói v2) tem **23,3% do desenho esverdeado**, verdor médio **+8,3**.
A v3 em produção tem **1,0%** e verdor **−3,5**, com a mesma tinta (11,5%). Falta **croma e bandas**, não movimento.

## O que fazer (só isto, sem reescrever o motor)
1. **Atlas 4 → 6 linhas**: 3 base (grafite frio, grafite quente, verde-escuro) + 2 verdes + acento. A linha passa a
   ser `f(lum, radial, warmCut)` em vez de só `lum`.
2. **Bandas de anel**: `band = sin(k*a + t*0.35)` no ângulo esférico; onde `band > 0.6`, +1 linha de croma e +1 nível de glifo.
3. **Núcleo vivo**: segundo seno no eixo vertical, contraste alto no centro, pulsação 0,4 Hz.
4. **Especular em 2 oitavas**: a 2ª espalha glints pelo disco e alimenta a linha de acento (não `globalAlpha` por célula).
5. **Rasto cromático**: o `trail` escolhe linha do atlas (verde-frio) em vez de nível baixo.
6. **Poeira com cor**: 1 em cada 24 grãos em verde.

## Invariantes (se quebrar, reverte)
- CSP: zero `eval`, zero `new Function`, zero handler inline.
- `prefers-reduced-motion` → 1 frame estático, 0 rAF.
- Sem alocação por frame; sem `globalAlpha` por célula.
- Nada de tocar em `index.html`, `app.js` ou no build. **Não publicar** (produção é do dono).

## Medição (obrigatória, é o aceite)
`cd /home/teteu/boca-front/UI/work && python3 build.py` e depois o medidor que já existe:
`node ../hero-shot.mjs` (Playwright + `/usr/bin/chromium`) → `__heroPerf` (meanDraw, p95) + retrato PNG.
Mede **antes** e **depois** e põe os números em `RELATORIO-hero-v4.md`.

## Aceite
- tinta esverdeada entre **18% e 28%** do desenho, verdor médio **≥ +6** (mede na região da esfera, como o plano diz);
- **p95 draw ≤ 1,2 ms** desktop e 60 fps;
- retrato antes/depois no relatório e as 6 mudanças identificadas no código por comentário curto.
