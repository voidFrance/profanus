# Tarefa G — Frontend 1: tokens de design + primitivas de UI

Repo: `/home/teteu/profanus/PTAAS/app` (Next 15 + React 19 + TS strict + Tailwind v4). Stack: `../STACK.md`.
É um SaaS de relatórios técnicos: estética **dark, terminal, ASCII**, acento lima `#D4FF00`. Nada de roxo, nada de glassmorphism genérico.

**Possuis:** `design/tokens.json`, `design/DESIGN.md`, `app/globals.css`, `components/ui/*.tsx`, `components/ui/README.md`.
Não tocas em `app/page.tsx`, `app/layout.tsx`, `package.json`, nem em `app/(app)/*` (é da tarefa H).

## 1. `design/tokens.json` — a fonte da verdade
Grupos: `color` (ink, ink-2, ink-3, line, text, text-dim, volt, ok, warn, crit, high, med, low), `space` (escala 4 px até 128), `type`
(família mono e sans, escala com `line-height` calculado pelas métricas: use `line-height` explícito em cada tamanho — é o que
dá CLS 0), `radius`, `shadow`, `motion` (`dur-1..3`: 120/200/320 ms; `ease-out`, `ease-in-out`), `z`.
Formato: objeto JSON simples, sem referências circulares.

## 2. `app/globals.css`
`@import "tailwindcss"` + `@theme` gerado a partir dos tokens (cores, spacing, font, radius, ease, duration) + um bloco
`@media (prefers-reduced-motion: reduce)` que zera as durações via `--motion-*`, e `:focus-visible` visível (2 px lima, offset 2).
Nada de cor hard-coded dentro de componente depois disto.

## 3. Primitivas em `components/ui/` (sem dependência externa, React puro + Tailwind)
`button.tsx` (variantes: primary/ghost/outline, `data-loading`, foco visível), `field.tsx` (label + input + erro, `aria-describedby`,
`aria-invalid`), `toggle.tsx` (switch acessível, `role="switch"`), `tabs.tsx` (teclado: setas, Home/End, `role="tablist"`),
`table.tsx` (densa, mono, cabeçalho sticky, `scope="col"`), `dialog.tsx` (focus trap, `aria-modal`, fecha com Esc, devolve foco),
`badge.tsx` (severidade → cor via token).
Cada um: props tipadas, ≤ 120 linhas, `forwardRef` onde faz sentido, hover só em `@media (hover: hover) and (pointer: fine)`.

## 4. `design/DESIGN.md`
Uma página: como se usa o token, as 6 primitivas, o que nunca fazer (cor crua, `!important`, animação de `filter`).

## Aceite
`npx tsc --noEmit` limpo; `npm run build` passa com `app/page.tsx` como está; uma página de demo `components/ui/DEMO.md` com o JSX
colado de cada primitiva (não precisa de rota). No fim, imprime ≤ 12 linhas: ficheiros, tokens, o que ficou por fazer.
