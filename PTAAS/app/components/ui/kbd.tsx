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
        "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-none border border-line-ui bg-void-850 px-1 font-mono text-micro leading-none text-text-secondary tabular-nums",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </kbd>
  );
}
