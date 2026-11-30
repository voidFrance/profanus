import type { ReactNode } from "react";

export function Kbd({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <kbd
      className={[
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-sm border border-border-strong bg-surface-elevated px-1 font-mono text-[10px] leading-none text-text-meta",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </kbd>
  );
}
