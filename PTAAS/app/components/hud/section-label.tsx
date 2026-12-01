import type { ReactNode } from "react";

/** Trilho de índice: "/01 SUPERFÍCIE" sobre uma régua de 1px. */
export function SectionLabel({
  index,
  children,
  className = "",
}: {
  index: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex min-w-0 items-center gap-3 border-t border-void-700 pt-2 text-micro font-medium uppercase ${className}`}
    >
      <span className="shrink-0 tabular-nums text-ember-text">/{index}</span>
      <span className="min-w-0 truncate text-text-primary">{children}</span>
    </div>
  );
}
