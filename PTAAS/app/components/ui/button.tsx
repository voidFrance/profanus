import { forwardRef, type ButtonHTMLAttributes } from "react";

export type ButtonVariant = "primary" | "outline" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  loading?: boolean | undefined;
}

const VARIANT: Record<ButtonVariant, string> = {
  primary:
    "glare bg-ember text-on-ember border border-ember hover-fine:-translate-y-px",
  outline:
    "bg-void-900 text-alabaster-100 border border-void-600 hover-fine:bg-void-850 hover-fine:border-ember/50",
  ghost:
    "bg-transparent text-alabaster-300 border border-transparent hover-fine:bg-void-850 hover-fine:text-alabaster-100",
};

const SIZE: Record<ButtonSize, string> = {
  sm: "h-[34px] px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-[15px]",
};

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
          "inline-flex items-center justify-center gap-2 rounded-md font-sans font-medium",
          "transition-[opacity,background-color,border-color,color,transform] duration-(--motion-dur-hover) ease-out",
          "active:translate-y-px disabled:active:translate-y-0",
          "disabled:pointer-events-none select-none cursor-pointer",
          loading ? "opacity-75" : "disabled:opacity-50",
          VARIANT[variant],
          SIZE[size],
          className,
        ].join(" ")}
        {...props}
      >
        {loading ? <span aria-hidden="true" className="font-mono">[...]</span> : null}
        {children}
      </button>
    );
  },
);
