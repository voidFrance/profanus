# Tarefa H — Frontend 2: ecrãs do produto + radar ASCII

Repo: `/home/teteu/profanus/PTAAS/app`. Estética e tokens: tarefa G (`design/tokens.json`, `components/ui/*`) — usa-os, não
inventes cores. Stack: `../STACK.md`. É um SaaS de relatórios técnicos: o dono do sistema cadastra um alvo, vê o run a correr
e lê achados com severidade. **Dados são mock por agora** (a API é da tarefa J).

**Possuis:** `components/ascii-radar.tsx`, `components/run-live.tsx`, `app/(app)/layout.tsx`, `app/(app)/mock.ts`,
`app/(app)/dashboard/page.tsx`, `app/(app)/assets/page.tsx`, `app/(app)/runs/[id]/page.tsx`, `app/(app)/findings/[id]/page.tsx`.

## 1. `ascii-radar.tsx` (o herói: tem de prender a atenção)
Canvas 2D, ~120×60 células de glifos, 60 fps, DPR-aware. Esfera/anel com **croma** (atlas de 6 linhas: 3 base + 2 verdes +
acento `#D4FF00`), bandas de anel (`sin(k*angulo + t*0.35)`), núcleo pulsante, glints especulares, rasto que desvanece.
Regras: zero alocação por frame, `prefers-reduced-motion` → 1 frame estático, `aria-hidden="true"` no canvas + texto
alternativo em `<p class="sr-only">`, pausa quando fora do viewport (IntersectionObserver) e em `document.hidden`.
Props: `{ onFrame?: (ms:number)=>void, cells?: number }`.

## 2. `dashboard/page.tsx`
Hero com o radar à direita (não em full-bleed) + 4 números (alvos, runs esta semana, achados abertos, críticos), lista dos
3 últimos runs com estado, e uma faixa "próximo passo" com uma única ação. Denso, mono, sem cards flutuantes.

## 3. `assets/page.tsx` — tabela de alvos
Colunas: alvo, tipo, estado de posse (verificado / pendente com o token DNS TXT para copiar), último run, severidade máxima.
Botão "Novo alvo" abre `dialog` (primitiva de G). Tabela com `table.tsx`.

## 4. `runs/[id]/page.tsx` + `run-live.tsx`
Fases E0–E5 como timeline vertical com contadores a subir e um terminal curto (linhas de log com timestamp mono).
Simula o avanço com `setInterval` (o SSE entra na tarefa J). Estado: `pending|running|done|error` por fase.

## 5. `findings/[id]/page.tsx`
Um achado: severidade em `badge`, CWE/CVE, endpoint, bloco de evidência (request/response em `<pre>` com scroll),
 impacto, correção, botão "descarregar .md". Sem prosa de marketing.

## Aceite
`npx tsc --noEmit` limpo, `npm run build` passa, o radar mede **≤ 2 ms por frame** (usa `performance.now()` no loop e expõe
`onFrame`), e as 4 rotas aparecem em `npm run dev`. No fim, imprime ≤ 12 linhas: ficheiros, ms por frame medido, o que ficou.
