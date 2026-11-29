# Profanus — plano concreto: herói ASCII ao nível da gravação + design espetacular

Escrito em 28/11/2026. Substitui a parte de design do `implementation_plan.md` do agy
(que fica válido na arquitetura de produto: planos, precificação server-side, `.md` AI-ready).
Evidência deste plano: `ev/thinkui/` (material ThinkUI), `ev/oss-design-tools.md` (ferramentas OSS verificadas).

---

## 0. O que vi na gravação, e a diferença medida

**A gravação** `~/screenrecording-2026-11-27_23-28-12.mp4`: 62,8 s, 1890×1018 a 60 fps, tela do
notebook, o site **antes** do rebrand — herói v2, uma esfera/anel ASCII denso, com bandas
concêntricas e croma verde em quase todo o traço.

**A produção hoje** (`https://boca.agendapix.dev.br/`, já com o título
"Profanus · Gateway OpenAI-compatível, liquidado em Pix", `app.3a9677fac2.js`): mean draw 0,78 ms,
p95 0,90 ms, 60 fps, canvas 1440×827, 0 erros de consola.

Medido na **mesma região** (só a área da esfera), mesma métrica:

| | tinta (desenho) | tinta esverdeada | verdor médio |
|---|---|---|---|
| gravação (v2) | 11,25% | **23,3% do desenho** | **+8,3** |
| produção (v3) | 11,52% | **1,0%** | **−3,5** |

Leitura: a v3 tem *mais* glifos que a v2 e **quase nenhuma cor** — o "uau" da gravação não era
mais animação, era **croma e estrutura de bandas**. O que falta ao herói é paleta, não movimento.
E a paleta quase não custa tempo: já está no atlas.

---

## 1. Herói v4 — seis mudanças, com custo e alvo

Base: `parts/ascii-hero.js` da v3 (mesmo motor, mesmos buffers, zero alocação por frame).

1. **Croma em toda a esfera, não só na limb.** Atlas de 4 → 6 linhas: 3 base (grafite frio,
   grafite quente, verde-escuro) + 2 verdes + acento. `row = f(lum, radial, warmCut)`.
   Alvo: tinta esverdeada 18–28% do desenho, verdor médio ≥ +6.
2. **Bandas de anel (o toro da gravação).** `band = sin(k·a + t·0.35)` no ângulo esférico;
   onde `band > 0,6`, +1 linha de croma e +1 nível de glifo. Anéis que giram devagar, custo
   dentro da mesma amostra.
3. **Núcleo vivo.** Segundo seno no eixo vertical, contraste alto no centro (o "olho" verde),
   pulsação 0,4 Hz. Reaproveita `sampleField`.
4. **Especular em duas oitavas.** A segunda oitava espalha glints pelo disco em vez de só na
   crista, e alimenta a linha de acento do atlas — nunca `globalAlpha` por célula.
5. **Rasto cromático.** O `trail` da v3 passa a escolher *linha do atlas* (verde-frio), não
   nível baixo: dá fósforo que desvanece, jeito de CRT.
6. **Poeira com cor.** 1 em cada 24 grãos de poeira em verde — profundidade com vida.

**Custo estimado:** +2 linhas de atlas (memória, não tempo) e 3 operações trigonométricas por
amostra grosseira (2 624 amostras) ≈ **+0,06 ms**. Gate: p95 ≤ 1,2 ms desktop, ≤ 0,6 ms mobile.

**Adiado (arriscado):** morphing esfera → túnel por ramo no scroll. Só depois de 1–6 provados,
porque duplica amostragem se for cross-fade.

---

## 2. Resto da página — animações de alto nível

ThinkUI operacional (chave instalada em `~/.gemini/config/mcp_config.json`; cliente
`~/.nodecode/thinkui.py`). Material já descarregado e inventariado em `ev/thinkui/`.

| # | Onde | O quê | Custo |
|---|---|---|---|
| a | `header#nav .dock` | liquid glass variante `dark` (6 camadas, MIT), **uma** superfície de vidro por ecrã | 0 JS, ~1,5 kB CSS |
| b | `.btn--volt` | feixe perimetral (border-beam) em `::after` com máscara | 0 JS |
| c | `.eyebrow` | shiny text (gradiente + mask, sem JS) | 0 JS |
| d | painel SDK | "scan" em 3 estágios + cursor SMIL (o typing da v3 evolui) | 0 JS |
| e | `#payg` | spotlight no papel (v3) + feixe no plano recomendado | 0 JS |
| f | H1 | blur-text na entrada, removido no fim (`steps()` para não animar filtro) | 1 classe |

Regra da casa a manter: todo hover dentro de `@media (hover: hover) and (pointer: fine)`;
toda classe animada nova entra no bloco `prefers-reduced-motion` de `style.css`.

---

## 3. Gates (o contrato que não se quebra)

- **CSP strict**, zero `eval`/`new Function`, zero handler inline — medido no `prodcheck`.
- **CLS = 0,0000** em desktop, mobile, reduced e no-JS.
- **p95 draw < 2 ms**, 60 fps; `prefers-reduced-motion` = 1 frame estático, 0 rAF.
- **no-JS**: página completa, ilhas não hidratam, herói tem frame estático.
- **Bundle**: JS ≤ 60 kB gz (hoje 56,1), CSS ≤ 18 kB gz (hoje 16,6 — decisão em §6).
- **Ferramentas de medição**: `~/boca-front/UI/hero-shot.mjs` (Playwright + `/usr/bin/chromium`,
  devolve `__heroPerf` e o retrato), Lighthouse mobile, `prodcheck` nos 4 perfis.

---

## 4. Profanus PTaaS — melhorias ao plano do agy

O que o plano acerta: planos escalonados, preço 100% server-side com piso, anti-IDOR, `.md`
AI-ready, AES-256-GCM nas credenciais. Fica.

O que muda:

1. **Dither como camada de dados, não decoração.** O plano só tem `glyph-matrix` de fundo.
   `dither-kit` (MIT, npm 0.2.0 de 14-11-2026) desenha severidade/série em dither ordenado —
   é o que liga o herói ASCII à telemetria e faz a ferramenta parecer engenheirada.
2. **shadcn assenta em Radix, que está em manutenção desde 10/2026** → Base UI (MIT) para código novo.
3. **CLS e tokens têm de ser sistema, não promessa:** CapSize (line-height das métricas reais) +
   Fontsource (self-host) + Style Dictionary (o `DESIGN.md` gera `@theme` do Tailwind v4,
   verificado em CI).
4. **Motion com `LazyMotion` + `domAnimation` (~15 kB)**, não o pacote inteiro; NumberFlow (5,6 kB)
   nos contadores de achados/score; Sonner (9,2 kB) nos toasts; auto-animate (4 kB) nas listas.
5. **Nada de three.js/Lottie/Rive para o fundo** (181/75/88 kB gz): canvas 2D mede 1,9 ms p95 e
   custa 0 kB.
6. **Um só motor ASCII** entre site e app: o `AsciiRadar.tsx` do plano importa o motor provado
   no §1 em vez de reescrever.
7. **O que faltava:** `aria-hidden` + texto alternativo do canvas; **frame estático de fallback**
   (AVIF de 1 frame, ~8 kB) para no-JS e reduced-motion; Lighthouse no CI como gate, não só teste manual.
8. **Ícones:** ThinkUI não tem `shield` nem `radar` — o selo de escopo sai de `success`/`settings`
   ou desenha-se à mão (SVG SMIL, zero runtime).

Inventário completo, com licença/peso/atividade: `ev/oss-design-tools.md`.

---

## 5. Ordem de execução

0. Aprovar este plano (§6).
1. Herói v4 no staging (`tisme:/tmp/boca-front-work`): passos 1–6, medir `hero-shot` + `prodcheck`,
   comparar a métrica de croma com a tabela do §0.
2. Nav liquid glass + feixe no CTA + shiny text; medir de novo (mesmos 4 perfis).
3. Publicar com rollback (`UI/PUBLISH.txt`), registar os números em `UI/RELATORIO.md`.
4. Só então o PTaaS: scaffold Next.js, tokens do Style Dictionary, Base UI, Motion lazy, AsciiRadar
   a importar o motor do ponto 1.

## 6. Duas decisões que dependem de ti

1. **Orçamento de CSS:** 16,6 kB hoje, 12 kB declarados. Subir para 18 kB, ou cortar 4,6 kB
   (há 13 blocos de hover quase iguais e os `--t-*` herdados do transitions.dev)?
2. **Superfície:** o site vivo (já "Profanus · Gateway") é a marketing do PTaaS, ou o PTaaS
   ganha domínio próprio e o site fica só do gateway?
