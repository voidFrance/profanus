import Link from "next/link";
import type { Route } from "next";
import { SEVERITY_ORDER, type SeverityCounts } from "@/lib/queries/shared";

const META = {
  crit: { label: "Crítica", color: "bg-crit" },
  high: { label: "Alta", color: "bg-high" },
  med: { label: "Média", color: "bg-med" },
  low: { label: "Baixa", color: "bg-low" },
} as const;

/** Uma barra proporcional; a legenda leva à lista já filtrada. */
export function SeverityBar({ counts }: { counts: SeverityCounts }) {
  if (counts.total === 0) return null;

  return (
    <section
      aria-labelledby="severity-title"
      className="surface-forged rounded-[10px] border border-void-700 p-5"
    >
      <h2 id="severity-title" className="text-sm font-medium text-alabaster-100">
        Achados por severidade
      </h2>
      <div aria-hidden="true" className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-sm">
        {SEVERITY_ORDER.map((severity) =>
          counts[severity] > 0 ? (
            <span
              key={severity}
              className={`min-w-1 ${META[severity].color}`}
              style={{ flexGrow: counts[severity], flexBasis: 0 }}
            />
          ) : null,
        )}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
        {SEVERITY_ORDER.map((severity) => (
          <li key={severity}>
            <Link
              href={`/findings?severidade=${severity}` as Route}
              className="inline-flex items-center gap-2 text-[13px] text-alabaster-300 hover-fine:text-alabaster-100"
            >
              <span aria-hidden="true" className={`size-2 rounded-sm ${META[severity].color}`} />
              {META[severity].label}
              <span className="font-mono tabular-nums text-alabaster-100">{counts[severity]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
