# Ferramentas open-source de design — levantamento verificado (28/11/2026)

Alvo: site de produto B2B de cibersegurança (Profanus PTaaS), Next.js App Router + Tailwind v4 + TypeScript, identidade dark/terminal/ASCII, orçamento apertado (LCP < 2 s mobile, CLS 0, 60 fps, JS de marketing ≤ 90 kB gz).

**Como foi verificado.** Estrelas, licença, último push e arquivamento vêm da API do GitHub (`/repos/OWNER/REPO`), consultada em 28/11/2026. Pesos são gzip de bundle *completo* do pacote na Bundlephobia (`/api/size`), que é o pior caso — o custo real é o que sobrevive ao tree-shaking. Versão e data de publicação vêm do registry do npm. `[V]` = verificado por API; `[V-npm]` = licença/versão só pelo npm; `[?]` = não confirmado.

## (a) Motion

| Ferramenta | Repo | Licença | Atividade | gz (pacote) | Papel no Profanus | Ev. |
|---|---|---|---|---|---|---|
| motion | github.com/motiondivision/motion | MIT | push 2026-11-26, 35.707★ | 62,8 kB (v14.14) | espinha de animação; **usar `LazyMotion` + `domAnimation`** (~15 kB gz) e só nas rotas que precisam | [V] |
| lenis | github.com/darkroomengineering/lenis | MIT | 2026-11-27, 17.523★ | 6,0 kB (1.3.29) | scroll suave; só vale se houver scroll-link real | [V] |
| theatre.js | github.com/theatre-js/theatre | Apache-2.0 | 2024-08-14, 13.138★ | 30,7 kB (0.7.2) | editor visual de motion — **estagnado**, ver (b) das rejeições | [V] |
| Rive runtime | github.com/rive-app/rive-runtime | MIT | 2026-11-28, 1.271★ | `@rive-app/canvas` 88,1 kB (2.55.1) | animação vetorial interativa com estado (radar, ícones) | [V] |
| Lottie | github.com/airbnb/lottie-web | MIT | 2025-09-01, 32.637★ | 75,0 kB (5.13.0) | AE → web; pesado para o que dá | [V] |
| curtains.js | github.com/martinlaxenaire/curtainsjs | MIT | push 2025-04-03, 1.833★ | npm `curtainsjs` 8.1.6 (2024-05) | planos WebGL; **superado** por paper-shaders/ogl | [V][V-npm] |
| OGL | github.com/oframe/ogl | «none» no GH, MIT no npm | 2025-04-13, 4.766★ | 33,4 kB (1.0.11) | WebGL mínimo, sem three.js | [V] |
| paper-shaders | github.com/paper-design/shaders | Apache-2.0 | 2026-11-26, 4.047★ | `@paper-design/shaders` 62,8 kB (0.0.82); `-react` 81,1 kB | shaders de canvas sem dependências (mesh gradient, dot orbit, dither) — **shader sem engine** | [V][V-npm] |
| shadergradient | github.com/ruucm/shadergradient | «none» no GH | 2026-09-23, 3.280★ | build error na Bundlephobia | gradientes animados (Framer/Figma/React) | [V][?] |
| three.js | github.com/mrdoob/three.js | MIT | 2026-11-28, 119.612★ | 181,3 kB (0.187) | 3D real; caro demais para fundo | [V] |
| @react-three/fiber | github.com/pmndrs/react-three-fiber | MIT | 2026-10-21, 33.990★ | 56,3 kB (9.8.2) + three | 3D declarativo | [V] |
| split-type | npm `split-type` | ISC | 0.3.4, publicado 2023-10-22 | 4,2 kB | split de texto para reveals; **em React é grátis** (map sobre chars) | [V-npm] |
| flubber | github.com/veltman/flubber | MIT | 2022-11-08, 7.020★ | 17,7 kB (0.4.2) | morph de paths SVG — 4 anos sem push | [V] |
| rough-notation | github.com/rough-stuff/rough-notation | MIT | 2024-03-18, 9.769★ | 3,9 kB (0.5.1) | anotar achados no relatório (círculo/subrayado) | [V] |
| auto-animate | github.com/formkit/auto-animate | MIT | 2026-11-24, 13.974★ | 4,0 kB (0.11.0) | transições de lista no dashboard, zero config | [V] |
| anime.js | github.com/juliangarnier/anime | MIT | 2026-11-02, 75.193★ | 39,6 kB (4.5.0) | redundante com motion | [V] |
| atropos | github.com/nolimits4web/atropos | MIT | 2026-10-06, 3.616★ | 2,5 kB (2.0.2) | parallax 3D por toque, baratíssimo | [V] |
| embla-carousel | github.com/davidjerleke/embla-carousel | MIT | — | 6,8 kB (8.6.0) | carrossel com snap, acessível | [V-npm] |

## (b) Shaders, dither e ASCII

| Ferramenta | Repo | Licença | Atividade | gz | Papel | Ev. |
|---|---|---|---|---|---|---|
| **dither-kit** | github.com/Boring-Software-Inc/dither-kit · tripwire.sh/dither-kit | MIT | npm 0.2.0 de **2026-11-14** | não medido (canvas, sem deps de chart) | gráficos **ordenados com dither** (area/line/bar/pie/radar) para shadcn/ui + avatares generativos e washes | [V-npm] |
| dither-kit (core) | npm `@dither-kit/core` | MIT | 0.0.1, 2026-07-03 | não medido | versão inicial do mesmo motor | [V-npm] |
| dither-ui | github.com/drvova/dither-ui | ? | ativo 2026 | — | port Vue 3 do dither-kit | [?] |
| **textmode.js** | github.com/humanbydefinition/textmode.js | MIT | 0.18.2, 2026-10-31 | 62,5 kB | ASCII/textmode criativo em tempo real (p5/three-compatível) — referência de técnicas | [V][V-npm] |
| twgl.js | github.com/greggman/twgl.js | MIT | 2026-11-25, 3.037★ | 22,1 kB (7.0.0) | açúcar para WebGL cru | [V] |
| regl | github.com/regl-project/regl | MIT | 2026-10-17, 5.609★ | 36,8 kB (2.1.1) | WebGL funcional | [V] |
| asciify | npm `asciify` | BSD | 1.3.5, **2014-02-04** | — | ASCII de imagem, CLI; morto | [V-npm] |
| CanvasDither | github.com/NielsLeenheer/CanvasDither | ? | — | — | dithering P/B de imagem, biblioteca pequena | [?] |
| bookofshapes.com / grainient.supply / scrollshaders.com | — | — | — | — | **curadoria**, não código (referência visual e receitas GLSL) | [?] |

## (c) Ferramentas de design OSS (pipeline, não site)

| Ferramenta | Repo | Licença | Atividade | Papel | Ev. |
|---|---|---|---|---|---|
| Penpot | github.com/penpot/penpot | MPL-2.0 | 2026-11-28, 62.859★ | design platform OSS; fonte da verdade visual do DESIGN.md | [V] |
| Excalidraw | github.com/excalidraw/excalidraw | MIT | 2026-11-28, 136.447★ | fluxos do produto (jornada de pentest) desenhados e versionados | [V] |
| tldraw | github.com/tldraw/tldraw | «NOASSERTION» = tldraw license (**não** é OSS plena) | 2026-11-27, 51.645★ | canvas infinito; ler a licença antes | [V] |
| Style Dictionary | npm `style-dictionary` | Apache-2.0 | — | tokens DESIGN.md → CSS vars → `@theme` do Tailwind v4 | [V-npm] |
| Utopia | github.com/concrete-utopia/utopia | MIT | 2025-06-30, 3.776★ | escala fluida de tipo/espaço | [V] |
| Open Props | github.com/argyleink/open-props | MIT | 2026-10-11, 5.588★ | tokens CSS prontos, sem build | [V] |
| **CapSize** | github.com/seek-oss/capsize | MIT | 2026-11-17, 1.736★ | métricas tipográficas → line-height exato, **CLS 0 no texto** | [V] |
| Fontsource | github.com/fontsource/fontsource | MIT | 2026-11-28, 6.308★ | self-host das fontes (sem Google em runtime) | [V] |
| Geist | github.com/vercel/geist-font | OFL-1.1 | 2026-11-06, 3.795★ | sans+mono coerentes | [V] |
| IBM Plex | github.com/IBM/plex | OFL-1.1 | 2026-11-24, 11.809★ | mono de laboratório (escolha do DESIGN.md) | [V] |
| JetBrains Mono | github.com/JetBrains/JetBrainsMono | OFL-1.1 | 2025-01-31, 13.218★ | mono alternativa (ligaduras) | [V] |
| Tokens Studio | (GitHub não encontrado no slug testado) | ? | — | tokens no Figma; sem repo GH confirmado | [?] |

## (d) UI kits e primitivas

| Ferramenta | Repo | Licença | Atividade | gz | Papel | Ev. |
|---|---|---|---|---|---|---|
| shadcn/ui | github.com/shadcn-ui/ui | MIT | 2026-11-27, 129.321★ | copy-in (0 no bundle até usar) | base de componentes; hoje já assenta em Base UI | [V] |
| **Base UI** | github.com/mui/base-ui | MIT | 2026-11-28, 11.516★ | árvore, pequeno | primitivas acessíveis para código novo (Radix não é mais a única via) | [V] |
| Radix Primitives | github.com/radix-ui/primitives | MIT | 2026-10-14, 19.630★ | — | ainda válido, mas em modo manutenção | [V] |
| Ark UI | github.com/chakra-ui/ark | MIT | 2026-11-28, 5.489★ | — | primitivas multi-framework | [V] |
| Park UI | github.com/chakra-ui/park-ui | MIT | 2026-04-10, 2.386★ | — | componentes sobre Ark | [V] |
| Panda CSS | github.com/chakra-ui/panda | MIT | 2026-11-26, 6.262★ | — | CSS-in-JS type-safe (alternativa ao Tailwind) | [V] |
| MagicUI | github.com/magicuidesign/magicui | MIT | 2026-11-27, 23.643★ | copy-in | hero/terminal/border-beam (já no plano) | [V] |
| ReactBits | github.com/DavidHDev/react-bits | «NOASSERTION» (MIT + Commons Clause em parte) | 2026-11-28, 52.878★ | copy-in | ASCIIText, BlurText, CurvedLoop — **verificar licença por componente** | [V] |
| **NumberFlow** | github.com/barvian/number-flow | MIT | 2026-09-20, 7.842★ | 5,6 kB (0.6.2) | números animados (contagem de achados, score CVSS) | [V] |
| Sonner | github.com/emilkowalski/sonner | MIT | 2026-08-10, 13.319★ | 9,2 kB (2.0.8) | toasts de evento de scan | [V] |
| Vaul | github.com/emilkowalski/vaul | MIT | 2025-10-03, 8.802★ | 18,1 kB (1.1.2) | drawer de detalhe de achado | [V] |
| cmdk | npm `cmdk` | MIT | 1.1.1 | 16,3 kB | command palette (navegar achados) | [V-npm] |
| Motion Primitives | github.com/ibelick/motion-primitives | MIT | 2026-09-28, 7.059★ | copy-in | textos/menus animados prontos | [V] |

## (e) Curadoria / inspiração

cta.gallery, footer.design, 60fps.design, awwwards.com, land-book.com — fontes de referência citadas no plano; são galerias, não dependências. [não verificadas por API: são sites]

---

## O que isto muda no plano

1. **dither-kit** dá ao Profanus a assinatura que falta: telemetria de severidade (CRITICAL→PASS) desenhada em **dither ordenado**, coerente com o ASCII da hero e sem trazer uma lib de gráficos. O plano só previa `glyph-matrix` como fundo decorativo.
2. **Base UI** como base das primitivas (o plano fixa shadcn + `@amines`, sem dizer sobre o que assenta); shadcn hoje já emite sobre Base UI, e Radix está em manutenção.
3. **CapSize + Fontsource** fecham a promessa de **CLS 0**: line-height calculado das métricas da fonte e ficheiros self-hosted matam o salto de texto e a dependência de terceiros.
4. **Style Dictionary** faz o `DESIGN.md` deixar de ser prosa e passar a ser a fonte dos tokens (CSS vars + `@theme`), com verificação em CI.
5. **paper-shaders** substitui a ideia de "shader gradient" genérico por shaders de canvas sem engine (sem three.js): o fundo com dither/grain custa dezenas de kB, não 181.
