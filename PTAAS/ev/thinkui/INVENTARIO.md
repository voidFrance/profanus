# ThinkUI — inventário do que voltou (28/11/2026)

Cliente: `python3 /home/teteu/.nodecode/thinkui.py list|schema|call NOME '{json}'`
(endpoint https://thinkui.xyz/mcp, chave já em ~/.gemini/config/mcp_config.json).
Pasta desta evidência: `/home/teteu/profanus/PTAAS/ev/thinkui/`.

## Cobertura (corpus_stats)

> 1114 referências em 73 fluxos e 80 categorias; 119 materiais; 1698 ícones animados em 6 conjuntos (SVG real, MIT); 3802 elementos UI prontos (HTML+CSS, MIT); 1565 capturas de 277 produtos — 428 com licença permissiva, 1137 como referência/comparação.

## 1. Materiais (find_ui_materials role=motion)

| Biblioteca | Licença | Atividade | Papel |
|---|---|---|---|
| Motion (motiondivision/motion) | MIT | 33,7k ★, push 2026-09-22 | declarativa, gesto, layout |
| react-spring | MIT | 29,2k ★, 2026-09-15 | física de mola |
| Rive (rive-runtime) | MIT | 1,2k ★, 2026-09-22 | vector com state machine |
| Magic Animations | MIT | 8,6k ★, **parado desde 2022-08** | keyframes CSS (com aviso de abandono) |
| LottieFiles Free | varia por ficheiro | — | JSON de animação (qualidade variável) |

## 2. Liquid Glass (material original ThinkUI, MIT)

Guardado: `liquid-glass.css` (5 990 B) e `liquid-glass.html` (872 B).

Seis camadas: sombra · blur & luz · lente de rim (SVG refraction, opt-in) · tint · rim light · ink; mais grão na variante `frosted`. Quatro variantes: `default` (blur 18px, saturate 180%, tint branco 14%), `clear` (7px/190%/.36), `frosted` (22px/135%, grão, glow interno), `dark` (12px/150%, brightness .78, rim baixo). Tema via `--lg-*`; fallback `--lg-fallback` sem `backdrop-filter`; `prefers-reduced-transparency` e `prefers-contrast: more` tratados.

Avisos que contam para o orçamento: cada `backdrop-filter` repinta o que está atrás; poucas superfícies por ecrã; não animar o raio do blur; não empilhar vidro sobre vidro; a lente SVG é a camada mais cara — só numa superfície herói, nunca em listas.

## 3. Ícones animados (SMIL, autónomos, MIT) — 8 SVG guardados

| ficheiro | conjunto | duração | bytes |
|---|---|---|---|
| icon-loading-scan-in-progress-1.svg (`loading`) | EOS Icons | 1s, loop | 435 |
| icon-loading-scan-in-progress-2.svg (`bubble-loading`) | EOS Icons | 1s, loop, 4 partes escalonadas | 2 155 |
| icon-success-check-verification-1.svg (`check-all`) | line-md | 0,3/0,5s, escalonado | 928 |
| icon-success-check-verification-2.svg (`email-check`) | line-md | 0,2–0,9s | 1 173 |
| icon-upload-in-progress-1.svg (`upload`) | line-md | — | 668 |
| icon-upload-in-progress-2.svg (`arrow-rotate`) | line-md | — | 516 |
| icon-alert-severity-warning-1.svg (`alert`) | line-md | 0,2/0,6s | 676 |
| icon-alert-severity-warning-2.svg (`wind-alert`) | Meteocons | 6s, loop | 921 |

Conceitos existentes: account, attention, commerce, editing, error, favourite, loading, media, messaging, navigation, notification, search, settings, success, time, toggle, upload, weather. **Não há** `shield` nem `radar` — o selo de escopo tem de sair de `success`/`settings` ou ser feito à mão.

## 4. Elementos UI (Uiverse.io, MIT, HTML+CSS inline)

3802 elementos em Buttons, Cards, Checkboxes, Forms, Inputs, Notifications, Patterns, Radio-buttons, Toggle-switches, Tooltips, loaders. Nomes são arbitrários (`fat bat 0`, `mean yak 69`, `curvy earwig 79`), o que obriga a ler o markup antes de escolher. Amostras guardadas: `el-button.txt` (sparkle-button, 20 451 B de markup), `el-background-pattern.txt`, `el-loader2.txt`, `el-pattern3.txt` (checkered/grid). A qualidade é de codepen: bonito, mas raramente acessível por omissão (foco, contrastes, `aria`) — usar como matéria-prima, não como componente final.

## 5. Referências (find_ui_references)

Todas voltam como **"partial — not vision-verified"**: são capturas catalogadas por metadados (paleta, componentes, padrões), sem leitura visual. Para "live scan telemetry + severity sem parecer amador" voltou Supabase (Security & Performance Advisor, light 1600×901), PostX, GitHub iOS, Replit — ou seja, o corpus é forte em apps de consumo/dev e fraco em telemetria de segurança. Para tabela densa: Actual Budget "Reports Gnome Dark", Supabase, "Table". Para preços: Vercel Pricing (Hobby), cartões de tier. Conclusão: servem para **estrutura e vocabulário** (o que um dashboard de segurança mostra), não para acabamento.

## Veredicto

Bom: liquid glass (material completo, com fallbacks e avisos de performance), ícones SMIL (8 ficheiros, 516–2 155 B, zero runtime), licenças claras e atividade verificada nos materiais.
Fraco: referências sem visão (todas "partial"), elementos Uiverse sem acessibilidade, nomes aleatórios, zero material específico de cibersegurança (sem shield/radar).

As 5 peças que valem a pena no Profanus:
1. `liquid-glass.css` na barra de navegação e no painel de estado (variante `dark`), uma só superfície de vidro por ecrã.
2. `line-md/check-all` no "domínio verificado" e `line-md/alert` no selo de severidade (911 B e 676 B).
3. `eos-icons/loading` como estado "scan em curso" (435 B, SMIL puro, funciona sem JS).
4. `line-md/arrow-rotate` no "re-scan".
5. Material `Motion` (MIT) como biblioteca de animação do produto, e não GSAP — já é a escolha do plano, e a atividade (push 2026-09) confirma-a.
