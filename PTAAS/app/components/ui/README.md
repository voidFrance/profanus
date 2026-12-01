# Primitivas de UI (`components/ui`)

Componentes React puros + Tailwind v4, sem dependências externas de UI, usando exclusivamente os tokens de `design/tokens.json` (`app/globals.css`).

- `button.tsx` — `Button` (`primary` | `outline` | `ghost`; `sm` 32px | `md` 36px | `lg` 44px; `loading`, `forwardRef`)
- `field.tsx` — `Field` (`label`, `input`, `hint`, `error` com `aria-describedby` e `aria-invalid`)
- `toggle.tsx` — `Toggle` (`role="switch"`, `aria-checked`)
- `tabs.tsx` — `Tabs` (`role="tablist"`, navegação por setas, `Home` e `End`)
- `table.tsx` — `Table`, `Thead`, `Tbody`, `Tr`, `Th`, `Td` (densa, `font-mono`, cabeçalho sticky)
- `dialog.tsx` — `Dialog` (`aria-modal`, focus trap, fecha com `Escape`, devolve foco)
- `badge.tsx` — `Badge` (`crit` | `high` | `med` | `low` | `ok` | `warn`)
