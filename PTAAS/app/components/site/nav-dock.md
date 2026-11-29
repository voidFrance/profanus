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

- **2 links:** `Como funciona` → `/#como-funciona`, `Planos` → `/#planos`.
- **2 acções:** `Entrar` (ghost) → `/login`, `Pedir varredura` (primário ember + `glare`) → `/#pedido`.
- Marca: símbolo `P` 28×28 em `ember` + `<Wordmark />` (PROFANUS, tracking .22em).
- `<700px`: só marca + CTA; wordmark, links e `Entrar` desaparecem.

## Layout

Fixa a `top: 14px`, `max-w-[1180px]`, `rounded-xl` (12px), `border-void-700`,
`bg-void-900/75` + `backdrop-blur-xl`, altura 56px. Ao usar a landing, deixar
`padding-top` no primeiro bloco para a pílula não tapar conteúdo. Não colocar
outro nav fixo na mesma página.
