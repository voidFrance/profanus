import { forwardRef, type HTMLAttributes } from "react";

export type BadgeSeverity =
  | "crit"
  | "high"
  | "med"
  | "low"
  | "info"
  | "ok"
  | "warn";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  severity: BadgeSeverity;
}

const SEVERITY_CLASS: Record<BadgeSeverity, string> = {
  crit: "border-sev-critical/35 bg-sev-critical/12 text-sev-critical",
  high: "border-sev-high/35 bg-sev-high/12 text-sev-high",
  med: "border-sev-medium/35 bg-sev-medium/12 text-sev-medium",
  low: "border-sev-low/35 bg-sev-low/12 text-sev-low",
  info: "border-sev-info/35 bg-sev-info/12 text-sev-info",
  ok: "border-state-verified/35 bg-state-verified/12 text-state-verified",
  warn: "border-state-running/35 bg-state-running/12 text-state-running",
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
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[4px] border px-1.5 py-[3px] font-mono text-[10.5px] font-medium uppercase leading-none tracking-[0.08em]",
        SEVERITY_CLASS[severity],
        className,
      ].join(" ")}
      {...props}
    >
      <span aria-hidden="true" className="size-1.5 rounded-[1px] bg-current" />
      {children}
    </span>
  );
});
