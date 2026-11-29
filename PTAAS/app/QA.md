# QA — Frontend Profanus

Dono: terminal `qa`. Âmbito desta ronda: `components/brand/wordmark.tsx`,
`app/globals.css`, `QA.md` (e dedupe autorizado em `components/landing/landing.css`).
Data: 28/11/2026. App: `/home/teteu/profanus/PTAAS/app`.

Comando único de verificação:

```bash
cd /home/teteu/profanus/PTAAS/app \
  && npx tsc --noEmit \
  && npm run build \
  && npm test \
  && for p in / /dashboard /assets /runs/run-048 /findings/F-1042; do \
       printf '%s ' "$p"; curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:3000$p"; \
     done
```

---

## 0. Veredicto

**VERDE** nos gates desta ronda (tipos, build, testes, smoke). Restam violações
de cor crua que pertencem a `landing` e `motion` — listadas em §4, nenhuma bloqueia.

| Gate | Resultado | Números |
|---|---|---|
| `npx tsc --noEmit` | ✅ PASSA | 0 erros |
| `npm run build` | ✅ PASSA | 15 rotas geradas, sem erro RSC/client |
| `npm test` | ✅ PASSA | 83 testes: 71 pass, 0 fail, 12 skip ambientais |
| dev server `:3000` | ✅ | `npm run dev`, ready em 1.2 s |
| Smoke HTML | ✅ 5/5 | 200 em todas; `error_hits=0` |
| Cor crua fora de `globals.css` | ❌ | 10 ocorrências em 5 ficheiros (§4.1) |
| `transition-all` | ✅ | 0 |
| `bg-zinc*` / `text-white` / `bg-black` | ✅ | 0 |
| Animação de `filter`/`box-shadow`/`width`/`height` | ✅ | 0 (todos os `@keyframes` só `transform`/`opacity`) |
| `prefers-reduced-motion` em todo o movimento | ✅ | 0 lacunas |
| Hover sem `hover-fine` | ⚠️ | 1 ocorrência, baixa severidade (§4.2) |

Smoke (bytes / marcadores de erro):

| Rota | HTTP | bytes | `Application error`/stack |
|---|---|---|---|
| `/` | 200 | 50 580 | 0 |
| `/dashboard` | 200 | 44 846 | 0 |
| `/assets` | 200 | 43 106 | 0 |
| `/runs/run-048` | 200 | 60 702 | 0 |
| `/findings/F-1042` | 200 | 43 089 | 0 |

Acessibilidade estrutural: `html lang="pt-BR"` + `data-theme="dark"` presentes;
exactamente 1 `<h1>` por rota (5/5).

---

## 1. Wordmark (item 1)

`components/brand/wordmark.tsx` estava, no início desta ronda, **já reposto**
(não era o stub — `size` existia). Verifiquei o contrato e mantive-o:

- SVG `viewBox="0 0 252 34"`, `role="img"`, `aria-label="PROFANUS"`;
- props `{ className?: string; size?: number }`, default `size = 168`;
- tracking apertado (`letterSpacing="-1.6"`), gradiente de metal polido e ponto de
  brasa no U final (`var(--color-ember)` a 25% + `var(--color-ember-hot)`);
- `id` do gradiente via `useId` (seguro com várias instâncias).

**Corrigido:** os 5 stops do gradiente usavam hex cru no componente
(`#ffffff`, `#d7c9c5`, `#6e5f5c`, `#f2eae6`, `#a99a96`). Passaram a
`var(--chrome-1..5)`, definidos uma só vez em `globals.css` e partilhados com
`surface-chrome` — zero cor crua no componente.

Verificação: `Wordmark size={128}` em `/` renderiza `<svg width="128" height="17">`;
os stops saem como `stop-color="var(--chrome-N)"` e as vars resolvem no CSS servido.

---

## 2. `app/globals.css` — tokens e utilities (item 2)

Nomes **exactos** confirmados (todos presentes antes e depois):

Cores (`@theme static`):
`--color-ink`, `--color-ink-2`, `--color-ink-3`, `--color-ink-4`,
`--color-line`, `--color-text`, `--color-text-dim`, `--color-ash`,
`--color-ember`, `--color-ember-hot`, `--color-blood`,
`--color-volt` (alias legado de `ember`), severidades
`--color-ok/warn/crit/high/med/low`.

Utilities (`@utility`):
`surface-forged`, `surface-heat`, `surface-chrome`, `surface-plume`, `crt`,
`glow-ember`, `ring-ember`, `dialog-in`.

Acrescentado nesta ronda:
`--chrome-1..5` (stops do metal, única casa de cor crua além dos tokens) e,
para a landing, `crt-scan`, `crt-noise`, `crt-vignette`, `animate-marquee`,
`animate-marquee-paused` + `@keyframes profanus-marquee`.

Verificação no CSS servido (`layout.css`): todas as utilities acima compilam
(`.surface-*`, `.crt`, `.glow-ember`, `.ring-ember`, `.crt-scan/noise/vignette`).
`prefers-reduced-motion` zera `--motion-dur-1..5` e a default duration.

---

## 3. Duplicação em `components/landing/landing.css` (item 3)

**Sim, duplicava** os mesmos nomes: `surface-forged`, `surface-heat`,
`surface-chrome`, `surface-plume`, `crt`, `glow-ember` (e re-declarava
`--color-ember/ember-hot/blood/ash`). Removida.

Achado importante durante a remoção: o PostCSS do Next só compila `@utility`
no ficheiro de entrada do Tailwind (`globals.css`). As utilities privadas da
landing em `landing.css` ficavam **em bruto** no CSS servido — prova:
`page.css` tinha literalmente `@utility crt-scan { ... }` e nenhuma regra
`.crt-scan`, tanto em dev como na build de produção. Ou seja, as camadas CRT do
hero e o marquee não tinham estilo.

Correcção: `crt-scan`, `crt-noise`, `crt-vignette`, `@keyframes profanus-marquee`
e `animate-marquee(-paused)` passaram para `globals.css` (ficheiro meu nesta
ronda), onde compilam. `landing.css` ficou só com os overrides de `--font-sans` /
`--font-mono` do `next/font`. Nada partiu: `/` continua 200 e o CSS servido
passou a conter `.crt-scan`, `.crt-noise`, `.crt-vignette` e `.animate-marquee`.

---

## 4. Violações encontradas (ficheiro:linha)

### 4.1 Cor crua fora de `globals.css` — 10 ocorrências (pré-existentes, dono: landing/motion)

- `app/page.tsx:19` e `:20` — `linear-gradient(#ff7a45… #e0241f… #7a0d16)` e
  `box-shadow rgb(224 36 31 …)` em `style` inline.
- `components/landing/hero.tsx:106` e `:108` — idem (CTA do hero).
- `components/landing/pipeline.tsx:62` e `:63` — gradiente/rgb inline.
- `components/landing/final-cta.tsx:67` e `:69` — gradiente/rgb inline.
- `components/fx/scanlines.tsx:12` — `rgba(255,255,255,.035)` inline (dono: motion).
- `app/layout.tsx:63` — `themeColor: "#060607"` (excepção aceitável: metadata do
  browser exige literal; não é estilo de componente).

Fallbacks hex em `components/ascii-radar.tsx` (`readTokenColor(..., "#hex")`) não
contam como violação: só actuam se a var não existir.

Sugestão (para os donos): trocar inline por
`linear-gradient(135deg, var(--color-ember-hot), var(--color-ember), var(--color-blood))`
e `color-mix(in srgb, var(--color-ember) 40%, transparent)`; ou expor uma
`@utility` de CTA canónica em `globals.css` (posso fazê-lo na próxima ronda).

### 4.2 Hover sem `hover-fine` — 1 ocorrência (dono: landing)

- `components/landing/ticker.tsx:21` — `group-hover:animate-marquee-paused`.
  É pausa de animação (não movimento), logo severidade baixa; ainda assim não
  usa o variant `hover-fine`. Restantes `:hover` do projecto estão todos dentro
  de `@media (hover:hover) and (pointer:fine)`.

### 4.3 Performance / reduced-motion

- `transition-all`: 0.
- Props de layout/filter/box-shadow animadas: 0. `@keyframes` auditados:
  `pro-fanus-dialog-in`, `profanus-marquee`, `prf-rise`, `prf-pulse`,
  `prf-shimmer`, `prf-fill`, `fx-glow-spin`, `fx-marquee`, `fx-row-in` — todos
  só `transform`/`opacity`.
- Loops (marquee, shimmer, glow-spin, pulse) têm guarda `prefers-reduced-motion`.
- `run-live.tsx` e a moldura de `findings/[id]` isolam movimento em
  `no-preference`; ASCII respeita reduced-motion via `matchMedia`.

---

## 5. Correcções desta ronda

| Ficheiro | Alteração |
|---|---|
| `components/brand/wordmark.tsx` | Stops do gradiente passam de hex cru a `var(--chrome-1..5)`; contrato `{ className?, size? }` confirmado. |
| `app/globals.css` | + `--chrome-1..5`; `surface-chrome` usa as vars; + `crt-scan`, `crt-noise`, `crt-vignette`, marquee e keyframe (movidos da landing para compilarem). |
| `components/landing/landing.css` | Removidas as utilities duplicadas (`surface-*`, `crt`, `glow-ember`) e o `@theme` duplicado; fica só com os overrides de fonte. |
| `QA.md` | Reescrito com os números desta ronda. |

Operação de ambiente: havia dev servers duplicados/residuais (`:3100` e duas
instâncias em `:3000`) a escrever no mesmo `.next`, o que fez uma build falhar com
`PageNotFoundError /_document`. Foram terminados; ficou **um** dev server em
`:3000` (`nohup npm run dev > /tmp/profanus-dev.log 2>&1 &`).

---

## 6. Pendências e responsáveis

| # | Item | Dono | Severidade |
|---|---|---|---|
| 1 | 8 cores cruas inline em `page.tsx`, `hero.tsx`, `pipeline.tsx`, `final-cta.tsx` | landing | média (regra AGENTS §1) |
| 2 | `rgba()` inline em `scanlines.tsx` (usar `crt-scan` já canónico) | motion | baixa |
| 3 | `group-hover` sem `hover-fine` no ticker | landing | baixa |
| 4 | `themeColor` literal em `layout.tsx` | landing | aceite (metadata) |
| 5 | Título de documento igual em todas as rotas (falta `metadata.title` por página) | motion | baixa (SEO/UX) |

Nada disto bloqueia build, tipos, testes ou smoke.
