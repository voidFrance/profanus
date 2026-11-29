import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "outline" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  loading?: boolean | undefined;
}

/*
 * Um só sistema de botões (e de links com cara de botão).
 * Hover: um preenchimento sobe de baixo (.btn::before, só transform); o
 * ícone vetorial do botão reage (BtnIcon). Clique: o botão afunda 3%.
 * Alturas: sm 32 · md 36 · lg 44 — vizinhos usam sempre o mesmo tamanho.
 */
const VARIANT: Record<ButtonVariant, string> = {
  primary: "btn btn-primary glare border border-ember bg-ember text-on-ember",
  outline:
    "btn btn-outline border border-border-strong bg-surface-elevated text-alabaster-100 hover-fine:border-alabaster-400/50",
  ghost: "btn btn-ghost border border-transparent bg-transparent text-alabaster-300 hover-fine:text-alabaster-100",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 gap-1.5 px-2.5 text-[12.5px]",
  md: "h-9 gap-2 px-3.5 text-[13px]",
  lg: "h-11 gap-2 px-5 text-[15px]",
};

const BASE =
  "group inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[6px] font-sans font-medium " +
  "cursor-pointer transition-[border-color,color,transform] duration-(--motion-dur-hover) ease-out active:scale-[0.97] " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember " +
  "disabled:pointer-events-none";

/** Classes de botão para usar em <Link> e <a>. */
export function buttonClasses({
  variant = "outline",
  size = "md",
  className = "",
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return [BASE, VARIANT[variant], SIZE[size], className].join(" ");
}

export type BtnIconName = "arrow-right" | "arrow-up-right" | "download" | "refresh" | "plus" | "copy";

/** Ícones de botão, em vetor, com micro-animação no hover do botão (group). */
export function BtnIcon({ name, className = "" }: { name: BtnIconName; className?: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const cls = `btn-icon btn-icon-${name} size-[15px] shrink-0 ${className}`;
  switch (name) {
    case "download":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path className="btn-dl-arrow" d="M8 2.5v7M5 6.8l3 3l3 -3" {...common} />
          <path d="M3 11.5v1.5h10v-1.5" {...common} />
        </svg>
      );
    case "refresh":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path d="M13 8a5 5 0 1 1 -1.6 -3.7M13 2.8v2.6h-2.6" {...common} />
        </svg>
      );
    case "arrow-up-right":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path d="M5 11l6 -6M6 5h5v5" {...common} />
        </svg>
      );
    case "plus":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path d="M8 3.5v9M3.5 8h9" {...common} />
        </svg>
      );
    case "copy":
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path d="M5.5 5.5h7v7h-7zM3.5 10.5v-7h7" {...common} />
        </svg>
      );
    default:
      return (
        <svg aria-hidden="true" viewBox="0 0 16 16" className={cls}>
          <path d="M3 8h9.5M9 4.5l3.5 3.5l-3.5 3.5" {...common} />
        </svg>
      );
  }
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      loading = false,
      disabled,
      className = "",
      type = "button",
      children,
      ...props
    },
    ref,
  ) {
    const isDisabled = Boolean(disabled || loading);

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        data-loading={loading ? "true" : undefined}
        aria-busy={loading || undefined}
        className={[
          BASE,
          loading ? "opacity-75" : "disabled:opacity-50",
          VARIANT[variant],
          SIZE[size],
          className,
        ].join(" ")}
        {...props}
      >
        {loading ? (
          <svg aria-hidden="true" viewBox="0 0 14 14" className="size-3.5 shrink-0">
            <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeOpacity=".3" strokeWidth="1.5" />
            <path className="status-spin" d="M7 1.5a5.5 5.5 0 0 1 5.5 5.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        ) : null}
        {children}
      </button>
    );
  },
);
