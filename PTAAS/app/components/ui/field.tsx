import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from "react";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  /** Sinal à direita, dentro do campo (ex.: confirmação de verificação). Decorativo: o estado vai no texto. */
  adornment?: ReactNode;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(
  function Field(
    {
      label,
      error,
      hint,
      adornment,
      id,
      className = "",
      "aria-describedby": ariaDescribedBy,
      ...props
    },
    ref,
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;
    const showHint = Boolean(hint && !error);
    const describedBy =
      [error ? errorId : null, showHint ? hintId : null, ariaDescribedBy]
        .filter(Boolean)
        .join(" ") || undefined;

    return (
      <div className="flex min-w-0 flex-col gap-2">
        <label
          htmlFor={inputId}
          className="text-micro font-medium uppercase text-text-secondary"
        >
          {label}
          {props.required ? (
            <span aria-hidden="true" className="ml-1 text-sev-critical">
              *
            </span>
          ) : null}
        </label>
        <div className="relative">
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            "peer h-11 w-full min-w-0 rounded-none border bg-void-900 px-3 font-mono text-body text-text-primary sm:h-10",
            "placeholder:text-text-meta",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-950 disabled:text-text-meta",
            "transition-colors duration-(--motion-dur-1) ease-out",
            adornment ? "pr-10" : "",
            error
              ? "border-sev-critical focus-visible:border-sev-critical"
              : "border-line-ui hover-fine:border-text-meta focus-visible:border-ember-hot",
            className,
          ].join(" ")}
          {...props}
        />
        {adornment ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center"
          >
            {adornment}
          </span>
        ) : null}
        {/* Traço de foco: desenha da esquerda, confirma onde o cursor está. */}
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-x-px bottom-0 h-px origin-left scale-x-0",
            "transition-[scale] duration-(--motion-dur-2) ease-out",
            "peer-focus-visible:scale-x-100 motion-reduce:transition-none",
            error ? "bg-sev-critical" : "bg-ember-hot",
          ].join(" ")}
        />
        </div>
        {showHint ? (
          <p id={hintId} className="mt-1 text-micro text-text-meta">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p key={error} id={errorId} role="alert" className="fx-print mt-1 text-micro uppercase text-ember-text">
            ERRO — {error}
          </p>
        ) : null}
      </div>
    );
  },
);
