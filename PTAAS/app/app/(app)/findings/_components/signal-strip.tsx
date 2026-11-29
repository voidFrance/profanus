import type { ReactNode } from "react";

export interface SignalCell {
  label: string;
  value: ReactNode;
}

/** Faixa de sinais do achado: só células com dado real chegam aqui. */
export function SignalStrip({ cells }: { cells: SignalCell[] }) {
  return (
    <dl
      aria-label="Sinais do achado"
      className="flex flex-wrap divide-x divide-border-hairline overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated"
    >
      {cells.map((cell) => (
        <div key={cell.label} className="min-w-[120px] flex-1 px-4 py-3">
          <dt className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
            {cell.label}
          </dt>
          <dd className="mt-1 break-all font-mono text-[13px] tabular-nums text-alabaster-100">
            {cell.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
