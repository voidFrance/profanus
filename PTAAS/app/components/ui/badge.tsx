import { forwardRef, type HTMLAttributes } from "react";

export type BadgeSeverity = "crit" | "high" | "med" | "low" | "ok" | "warn";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  severity: BadgeSeverity;
}

const SEVERITY_CLASS: Record<BadgeSeverity, string> = {
  crit: "border-crit/40 bg-crit/15 text-crit",
  high: "border-high/40 bg-high/15 text-high",
  med: "border-med/40 bg-med/15 text-med",
  low: "border-low/40 bg-low/15 text-low",
  ok: "border-ok/40 bg-ok/15 text-ok",
  warn: "border-warn/40 bg-warn/15 text-warn",
};

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { severity, className = "", children, ...props },
  ref,
) {
  return (
    <span
      ref={ref}
      data-severity={severity}
      className={[
        "inline-flex shrink-0 items-center whitespace-nowrap rounded-sm border px-2 py-0.5 font-mono text-xs uppercase tracking-wider",
        SEVERITY_CLASS[severity],
        className,
      ].join(" ")}
      {...props}
    >
      {children}
    </span>
  );
});
