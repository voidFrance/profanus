# Auditoria de UX — landing pública do Profanus

**Data:** 2026-11-28 · **Âmbito:** `/`, primeira dobra e CTAs de `/precos` e `/docs` · **Sessão:** `ux-landing` (1440×900 e 390×844, http://localhost:3100) · **Modo:** só leitura, sem build nem servidor novo.

## Resumo

- A landing cumpre o essencial: produto visível no herói como consola real, uma CTA primária clara e prova real (pedido, resposta, impacto, correção, SHA-256) antes de qualquer lista de funcionalidades.
- A hierarquia e o ritmo aguentam 1440; a 390 não há overflow horizontal (390/390) e as CTAs do herói e do fecho têm 48 px.
- As falhas concentram-se no mobile (alvos de toque de 34–40 px, blocos de prova cortados) e na dock quando passa sobre as secções em papel (3,85:1).
- `/precos` desperdiça a primeira dobra: um herói de 419 px empurra a CTA dos planos para ~1180 px; `/docs` no desktop está bem servido.
- Foco e movimento estão corretos: anel `2px ember` com offset 2; com `prefers-reduced-motion` há 0 animações e 0 px de diferença entre duas capturas a 1 s.

## Problemas (priorizados por impacto na decisão do visitante)

| # | Problema | Evidência (screenshot) | Severidade | Correção sugerida | Ficheiro provável |
|---|---|---|---|---|---|
| 1 | `/precos` não tem a CTA dos planos acima da dobra: o herói (419 px) + intro deixam o primeiro cartão em y≈563 e o botão em y≈1180, num ecrã de 900. A única ação visível é a da dock. No mobile, o primeiro "Pedir proposta" só aparece depois de ~2 ecrãs. | `/tmp/opencode/ux-audit/landing/desk-09-precos.png` e `/tmp/opencode/ux-audit/landing/mob-06-precos.png` | alta | Reduzir o herói (padding 120→64/72 px), subir a grelha ~120 px e/ou pôr no herói uma ação secundária "Ver planos"; no mobile, CTA fixa do plano recomendado. | `app/app/precos/page.tsx`, `app/precos/_components/site-shell.tsx` |
| 2 | Alvos de toque abaixo de 44 px a 390: CTA da dock 34 px (todas as páginas), CTA dos planos da landing 40 px, "Descarregar .md" 36 px. São justamente as três ações que decidem. | `/tmp/opencode/ux-audit/landing/mob-01-fold.png`, `/tmp/opencode/ux-audit/landing/mob-03-plans.png`, `/tmp/opencode/ux-audit/landing/mob-02-proof.png` | alta | `h-11` (44 px) em `<700px`; manter 34/40 só em ponteiro fino. Rever também a marca (36 px). | `components/site/nav-dock.tsx`, `components/landing/plans.tsx`, `components/landing/finding-artifact.tsx` |
| 3 | Dock ilegível sobre papel: `alabaster-300` a 13 px sobre `void-900/75` composto com `paper-100` dá `#444343`, contraste **3,85:1** (AA pede 4,5). A pílula fica ainda num cinza lamacento que não pertence à paleta. | `/tmp/opencode/ux-audit/landing/desk-05-scope.png` | alta | Subir a opacidade para `bg-void-950/95` (ou sólido) e usar `text-alabaster-100` nos links; alternativa: variante clara da dock sobre secções `paper`. | `components/site/nav-dock.tsx` |
| 4 | A prova fica cortada a 390: os dois painéis de código têm 348 px de largura mas 487/606 px de conteúdo, com scroll horizontal interno sem barra visível nem indicação. O mesmo na documentação (comandos `curl` truncados). O produto promete "prova"; no telemóvel a prova não se lê. | `/tmp/opencode/ux-audit/landing/mob-02-proof.png` e `/tmp/opencode/ux-audit/landing/mob-05-docs.png` | média | Nos docs, `whitespace-pre-wrap break-words` em `<640px`; na prova, máscara de fade à direita + etiqueta "deslize" (11 px) e mono 10 px no mobile. | `components/landing/finding-artifact.tsx`, `app/app/docs/page.tsx` |
| 5 | As secções abaixo da dobra nascem com `opacity:0` no HTML servido e só aparecem com JS/IntersectionObserver. Sem JS, em impressão ou numa captura full-page, ~3.700 px de página ficam vazios (a secção em papel fica um bloco branco). | `/tmp/opencode/ux-audit/landing/desk-00-full.png` | média | Esconder apenas quando há JS (`html[data-js]`) ou trocar por animação CSS com estado final por omissão; garantir `@media print { opacity: 1 }`. | `components/landing/motion-primitives.tsx` |
| 6 | O mesmo plano tem ações com nomes diferentes e intenções diferentes: na landing "Falar com vendas" / "Começar"; em `/precos`, os três dizem "Pedir proposta". O visitante não sabe se está a comprar, a pedir proposta ou a falar com vendas. | `/tmp/opencode/ux-audit/landing/desk-03-proof.png` e `/tmp/opencode/ux-audit/landing/desk-10-precos-cta.png` | média | Um verbo por ação em todo o site; se houver dois caminhos, nomeá-los ("Começar" vs "Falar com operador"). | `components/landing/plans.tsx`, `app/precos/plans.ts` |
| 7 | No mobile a landing perde o "Entrar" (só no rodapé), mas `/docs` e `/precos` mantêm-no na dock. Um cliente que volta não tem login no topo da página principal. | `/tmp/opencode/ux-audit/landing/mob-01-fold.png` vs `/tmp/opencode/ux-audit/landing/mob-05-docs.png` | média | Mostrar "Entrar" compacto a `<700px` antes da CTA, como já acontece nas páginas internas. | `components/site/nav-dock.tsx` |
| 8 | Números de passo `01/02/03` em `ember` a 10 px sobre void: **4,31:1**, abaixo dos 4,5:1 para texto pequeno; visualmente parecem apagados. | `/tmp/opencode/ux-audit/landing/desk-04-steps.png` | baixa | Usar `ember-hot` (7,88:1) ou `alabaster-400` em texto ≤12 px. | `components/landing/how-it-works.tsx` |
| 9 | Os botões não recomendados dos planos têm borda `paper-200` sobre `paper-100`: **1,14:1**. Abaixo dos 3:1 exigidos para o limite de um controlo (WCAG 1.4.11); o botão lê-se quase sem forma. | `/tmp/opencode/ux-audit/landing/desk-10-precos-cta.png` | baixa | `border-paper-ink/20` ou `border-void-700/30`, com hover para `paper-ink`. | `app/precos/plans.ts` |
| 10 | A faixa "posse confirmada · somente leitura · prova com sha-256" (mono 10 px, caixa alta) fica debaixo da CTA, ocupa duas linhas a 390 e funciona como "status strip" no herói — proibida pelo orçamento de ruído. | `/tmp/opencode/ux-audit/landing/mob-01-fold.png` | baixa | Mover para a secção de prova/rodapé, ou converter numa linha de 12 px em `alabaster-400` sem tracking. | `components/landing/hero.tsx` |

## O que está bom e deve ficar

- **Prova antes da promessa.** O cartão de achado é o melhor elemento da página: pedido e resposta reais, impacto, correção e hash, com "Descarregar .md" funcional (testei: gera `F-1042.md`). É exatamente o que o brief pede.
- **Uma ação por bloco.** Herói com CTA primária e uma secundária textual; um botão por plano; uma CTA no fecho. A dock repetir a CTA é aceitável por ser persistente.
- **Navegação mínima e consistente.** Dois links + duas ações, estado ativo em `/precos` e `/docs`, colapso para marca + CTA a `<700px`.
- **Honestidade explícita.** "O que fica de fora" e o rodapé "verificação apenas com posse comprovada" aumentam a confiança sem prometer cobertura que não existe.
- **Foco visível.** `outline: solid 2px rgb(224,36,31)`, offset 2, em todos os interativos testados — inclusive nos botões primários.
- **Reduced motion completo.** Com `prefers-reduced-motion: reduce`: 0 animações, conteúdo já em `opacity:1` e esfera estática (0 px de diferença entre duas capturas a 1 s).
- **Sem overflow horizontal a 390** (scrollWidth = clientWidth = 390) e CTAs do herói/ fecho com 48 px.
- **Direção de arte contida.** Serifa só na segunda linha do título, um único acento, consola real em vez de ilustração — a página não parece um template SaaS.

---

**Método e limites:** 11 navegações ao servidor local, capturas em `/tmp/opencode/ux-audit/landing/`; contrastes calculados a partir das cores computadas e do fundo composto; toques medidos via `getBoundingClientRect`; reduced-motion comparado por `getAnimations()` e diferença de píxeis (`magick compare -metric AE`). Não foram avaliados formulários, `/login`, `/registro` nem o console.
