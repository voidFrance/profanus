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
  crit: "border-sev-critical/40 bg-sev-critical/10 text-sev-critical",
  high: "border-sev-high/40 bg-sev-high/10 text-sev-high",
  med: "border-sev-medium/40 bg-sev-medium/10 text-sev-medium",
  low: "border-sev-low/40 bg-sev-low/10 text-sev-low",
  info: "border-sev-info/40 bg-sev-info/10 text-sev-info",
  ok: "border-state-verified/40 bg-state-verified/10 text-state-verified",
  warn: "border-state-running/40 bg-state-running/10 text-state-running",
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
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap h-5 rounded-none border px-1.5 font-mono text-micro font-medium uppercase",
        SEVERITY_CLASS[severity],
        className,
      ].join(" ")}
      {...props}
    >
      <span aria-hidden="true" className="size-1.5 rounded-none bg-current" />
      {children}
    </span>
  );
});
