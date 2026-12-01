# Teardown: ProPublica article (editorial reference)

URL: https://www.propublica.org/article/ambetter-prior-authorization-denials (opened from homepage; 2026-11-30)
Shots: PTAAS/docs/research/propublica-article-1440.png, propublica-article-390.png (relative to the playwright workspace root; verify location with `ls PTAAS/docs/research`)
Caveat: this article has 0 `<table>`, 0 footnotes/sidenotes, 0 document embeds. Evidence = one SVG chart + source line + 2 inline links to PDFs. Table density: unmeasured.

## Measured (computed style)
| item | 1440 | 390 |
|---|---|---|
| body | Tiempos Text 20/32px, #31302d, 400 | 16/25.6px |
| measure | 754px = 59.4ch (ch = 12.69px) | 333px = 32.8ch, side gutter 21px |
| p spacing | margin-top 32px (1 line) | 24px |
| h1 | Feature Headline 48/48px, -0.48px, 500, #111110 | 28/33.6px |
| h2 / h3 / pullquote | 24/28.8 (700) / 20/24 (500) / 32/38.4 (500, -0.32px) | same h3, pull |
| ratio | 48:32:24:20 against 20 body = 2.4 / 1.6 / 1.2 / 1.0 | |
| sans (UI/meta) | Brut Grotesque; byline 14/19.6 700; caption 14/19.6 #5f5e59, mt 8-12px | |
| chart source line | Brut Grotesque 11/14.3px #5f5e59, mt 8px, full width 1150 | 11px, chart 333 wide, no h-scroll (doc 383<390) |
| chart axis/labels | 12/19.2px sans, fills #808080 and ~#cbcbcb, no border/bg | |
| Reporting Highlights box | bg #f2f1ed, padding 32px (20 at 390), no border, h3 20px, li 16/22.4 sans | |
| pullquote frame | 0.82px top rule #e3e2dd, padding 32px 0, mt 32 / mb 40 | |
| in-body link | underline only, color = text (#31302d), no hover color measured | |
| widths | text column 754; chart/figure 1150; small figures 357 (half column, floats beside text) | |
| colors | ink #111110, body #31302d, muted #5f5e59, rules #e3e2dd/#c8c6c0, panel #f2f1ed, white; accent red #ff4c3c, blue #006eb7 (links/UI); chart green #44c785 / red #f17267 | ~8 neutrals+2 accents |
| spacing steps | 8, 12, 20, 24, 32, 40 (4/8 base) | |
| motion | opacity .15-.2s on header/buttons, header transform .3s, CTA panel transform .2s ease-out. No scroll-reveal found. `transition: all` on links. | |

## Transferable devices
1. Serif prose + sans evidence: reading text in a serif, every factual artefact (byline, caption, source, chart labels) in a grotesque at 11-14px #5f5e59. Spec: 20/32 vs 14/19.6 vs 11/14.3. Maps to: narrative fields (impact, fix prose) serif/body; request/response, timestamps, CVSS, seal text in the sans/mono tier. The face switch tells the engineer "claim" vs "artefact" without a box.
2. Source line bound to the figure: `figcaption.source`, directly under the artefact, 8px gap, muted, starts with "Source:" and states method and exclusions ("urgent denials not included"). Maps to: line under each req/resp block: "Source: replay #id, scanner v, 2026-11-30T..., excluded: ...". It is the seal's text layer.
3. Highlights panel before the body: tinted block (#f2f1ed, 32px pad, no border) with h3 + 3 bold-lead bullets ("Delayed and Denied: ..."), 309px tall. Maps to: the 60s triage header of a finding: real? / impact / fix as three bold-lead lines, above the evidence. Tint instead of border keeps it quiet; pair with the seal.
Bonus: width ladder 357 / 754 / 1150 on a single 8px rhythm: prose narrow, evidence wide. Maps to: finding prose 754, evidence block full width.

## Avoid
1. Evidence as a Svelte SVG with no text equivalent and no per-datum link: nothing is copyable or linkable, claims point to evidence only by proximity. A finding needs copyable req/resp and anchors per line.
2. No claim-to-evidence mechanism at all (0 footnotes, 0 sidenotes, citations are plain underlined links to external PDFs): do not rely on proximity; number evidence (E1..) and reference it from the claim. Also skip `transition: all`.
