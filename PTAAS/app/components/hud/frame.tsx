import type { ReactNode } from "react";

export type FrameVariant = "default" | "accent" | "flush";

export interface FrameProps {
  variant?: FrameVariant;
  header?: ReactNode;
  meta?: ReactNode;
  crosshairs?: boolean;
  className?: string;
  children: ReactNode;
}

const CORNER: Record<"tl" | "tr" | "bl" | "br", string> = {
  tl: "-left-1 -top-1",
  tr: "-right-1 -top-1",
  bl: "-bottom-1 -left-1",
  br: "-bottom-1 -right-1",
};

/** Marca "+" 9×9 num canto do quadro; fica fora do clip, em irmão do quadro. */
export function Crosshair({ corner }: { corner: "tl" | "tr" | "bl" | "br" }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 9 9"
      width={9}
      height={9}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="square"
      className={`pointer-events-none absolute z-10 text-void-600 ${CORNER[corner]}`}
    >
      <path d="M4.5 0v9M0 4.5h9" />
    </svg>
  );
}

const SURFACE: Record<FrameVariant, string> = {
  default: "frame",
  accent: "frame border-ember/50! after:bg-ember/50!",
  flush: "border border-void-700 bg-void-900",
};

export function Frame({
  variant = "default",
  header,
  meta,
  crosshairs = false,
  className = "",
  children,
}: FrameProps) {
  const hasHeader = header != null || meta != null;
  return (
    <div className="relative min-w-0">
      <div className={[SURFACE[variant], "min-w-0", className].filter(Boolean).join(" ")}>
        {hasHeader ? (
          <div className="flex h-9 items-center justify-between gap-3 border-b border-void-700 px-3">
            <span className="hud-micro min-w-0 truncate text-text-secondary">{header}</span>
            {meta != null ? (
              <span className="hud-micro shrink-0 tabular-nums">{meta}</span>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
      {crosshairs ? (
        <>
          <Crosshair corner="tl" />
          <Crosshair corner="tr" />
          <Crosshair corner="bl" />
          <Crosshair corner="br" />
        </>
      ) : null}
    </div>
  );
}
