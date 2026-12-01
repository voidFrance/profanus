# NavDock

Pílula fixa do site v2 (`components/site/nav-dock.tsx`). Server component.

## Contrato

```tsx
import { NavDock, type NavDockActive } from "@/components/site/nav-dock";

<NavDock />
<NavDock active="planos" />
<NavDock active="como-funciona" className="…" />
```

| prop | tipo | default | notas |
|---|---|---|---|
| `active` | `"como-funciona" \| "planos"` | — | aplica `aria-current="location"` ao link. |
| `className` | `string` | `""` | entra no `<header>` fixed (posicionamento/offset). |

## Estrutura fixa

- Barra fixa de 64px, largura total, células com divisórias de 1px `void-700`.
- Células: marca (quadrado `P` ember + Wordmark), links "Como funciona" / "Planos" separados por "+", SIS_HORA (`SysClock`, ≥1280), "Entrar" (≥640) e "Pedir varredura ↗" (primário).
- `<1024`: marca + CTA + botão "Menu" (`<details>`) com os links.
- Sem cantos arredondados, sem blur, sem sombra. Deixar `padding-top` ≥ 64px no primeiro bloco.
