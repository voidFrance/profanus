import type { ButtonHTMLAttributes, ReactNode } from "react";

interface AuthSubmitProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  pending: boolean;
  children: ReactNode;
}

/**
 * CTA primária dos ecrãs de entrada: ember sólido, rótulo mantido e cursor
 * "_" a piscar enquanto espera (aria-busy).
 */
export function AuthSubmit({
  pending,
  children,
  className = "",
  disabled,
  ...props
}: AuthSubmitProps) {
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      className={[
        "inline-flex h-11 w-full items-center justify-center gap-2 border border-ember",
        "bg-ember font-mono text-micro font-medium uppercase text-on-ember",
        "transition-[background-color,color,border-color] duration-140 ease-smooth",
        "hover:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100",
        "disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-850 disabled:text-alabaster-400 disabled:hover:bg-void-850 disabled:active:translate-y-0",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
      {pending ? (
        <span aria-hidden="true" className="cursor-blink" />
      ) : null}
    </button>
  );
}
