import type { ButtonHTMLAttributes, ReactNode } from "react";

interface AuthSubmitProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> {
  pending: boolean;
  children: ReactNode;
}

/**
 * CTA primária dos ecrãs de entrada: ember sólido, glare no hover e anel de
 * espera discreto. Não usa o `[...]` da primitiva antiga — o estado de loading
 * é um spinner, não um código de terminal.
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
        "btn btn-primary glare inline-flex h-12 w-full items-center justify-center gap-2 rounded-md border border-ember",
        "bg-ember font-sans text-[15px] font-medium text-on-ember",
        "transition-transform duration-(--motion-dur-hover) ease-out",
        "hover-fine:-translate-y-px active:translate-y-0",
        "disabled:pointer-events-none disabled:opacity-60",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {pending ? (
        <span
          aria-hidden="true"
          className="size-3.5 animate-spin rounded-full border-2 border-on-ember/30 border-t-on-ember motion-reduce:animate-none"
        />
      ) : null}
      {children}
    </button>
  );
}
