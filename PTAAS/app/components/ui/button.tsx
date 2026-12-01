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
 * Primário: preenchimento ember, tinta on-ember; hover ember-hot, clique blood.
 * Clique: escala .97 em 90ms (só opacidade com movimento reduzido).
 * Alturas: sm 32 · md 36 · lg 44 — vizinhos usam sempre o mesmo tamanho.
 * O lg primário leva chanfro; nele o foco desenha para dentro (o clip cortaria).
 */
const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "border border-ember bg-ember text-on-ember hover-fine:not-disabled:border-ember-hot hover-fine:not-disabled:bg-ember-hot " +
    "active:not-disabled:border-blood active:not-disabled:bg-blood active:not-disabled:text-text-primary",
  outline:
    "border border-line-ui bg-void-900 text-text-primary hover-fine:not-disabled:border-text-meta hover-fine:not-disabled:bg-void-800",
  ghost:
    "border border-transparent bg-transparent text-text-secondary underline decoration-transparent underline-offset-4 " +
    "hover-fine:not-disabled:text-text-primary hover-fine:not-disabled:decoration-ember",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-8 gap-2 px-3",
  md: "h-9 gap-2 px-3",
  lg: "h-11 gap-2 px-5",
};

const BASE =
  "group relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-none font-mono text-micro font-semibold uppercase " +
  "cursor-pointer transition-[border-color,background-color,color,text-decoration-color,scale,opacity] duration-(--motion-dur-1) ease-snap " +
  "active:not-disabled:scale-[0.97] motion-reduce:active:not-disabled:scale-100 motion-reduce:active:not-disabled:opacity-80 " +
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember " +
  "disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-850 disabled:text-text-meta disabled:no-underline";

function shape(variant: ButtonVariant, size: ButtonSize) {
  return variant === "primary" && size === "lg"
    ? "chamfer focus-visible:-outline-offset-2!"
    : "";
}

/** Classes de botão para usar em <Link> e <a>. */
export function buttonClasses({
  variant = "outline",
  size = "md",
  className = "",
}: { variant?: ButtonVariant; size?: ButtonSize; className?: string } = {}) {
  return [BASE, VARIANT[variant], SIZE[size], shape(variant, size), className].join(" ");
}

export type BtnIconName = "arrow-right" | "arrow-up-right" | "download" | "refresh" | "plus" | "copy";

/** Ícones de botão, em vetor, com micro-animação no hover do botão (group). */
export function BtnIcon({ name, className = "" }: { name: BtnIconName; className?: string }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "square" as const,
    strokeLinejoin: "miter" as const,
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
          VARIANT[variant],
          SIZE[size],
          shape(variant, size),
          className,
        ].join(" ")}
        {...props}
      >
        {children}
        {loading ? (
          <span aria-hidden="true" className="cursor-blink pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2" />
        ) : null}
      </button>
    );
  },
);
