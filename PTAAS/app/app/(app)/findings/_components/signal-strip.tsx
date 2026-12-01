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
      className="flex flex-wrap divide-x divide-void-700 frame"
    >
      {cells.map((cell) => (
        <div key={cell.label} className="min-w-[120px] flex-1 px-4 py-3">
          <dt className="font-mono text-micro uppercase text-alabaster-400">
            {cell.label}
          </dt>
          <dd className="mt-1 break-all font-mono text-body tabular-nums text-alabaster-100">
            {cell.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
