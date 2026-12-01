import type { ReactNode } from "react";

/** Par chave_valor em micro caps: chave a400, valor a100, tabular. */
export function Readout({ k, v }: { k: string; v: ReactNode }) {
  return (
    <span className="inline-flex min-w-0 items-baseline gap-2 text-micro font-medium uppercase tabular-nums">
      <span className="shrink-0 text-text-meta">{k}</span>
      <span className="min-w-0 truncate text-text-primary">{v}</span>
    </span>
  );
}

/** Medidor de varredura: `cells` células quadradas, as preenchidas em ember. value 0..1. */
export function ScanMeter({
  value,
  label,
  cells = 20,
}: {
  value: number;
  label: string;
  cells?: number;
}) {
  const safe = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const pct = Math.round(safe * 100);
  const total = Math.max(1, Math.floor(cells));
  const filled = Math.round(safe * total);
  return (
    <div className="flex min-w-0 items-center gap-3 text-micro font-medium uppercase tabular-nums">
      <span className="shrink-0 text-text-meta">{label}</span>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="flex min-w-0 gap-0.5"
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            aria-hidden="true"
            className={`h-2.5 w-1 shrink-0 ${i < filled ? "bg-ember" : "bg-void-700"}`}
          />
        ))}
      </div>
      <span className="shrink-0 text-text-primary">{pct}%</span>
    </div>
  );
}
