import { forwardRef, useId, type InputHTMLAttributes } from "react";

export interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
}

export const Field = forwardRef<HTMLInputElement, FieldProps>(
  function Field(
    {
      label,
      error,
      hint,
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
      <div className="flex min-w-0 flex-col gap-1">
        <label
          htmlFor={inputId}
          className="font-mono text-xs uppercase tracking-wider text-text-dim"
        >
          {label}
          {props.required ? (
            <span aria-hidden="true" className="ml-1 text-crit">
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
            "peer h-11 w-full min-w-0 rounded-sm border bg-ink-2 px-3 font-mono text-sm text-text sm:h-10",
            "placeholder:text-text-dim",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "transition-colors duration-(--motion-dur-1) ease-out",
            error
              ? "border-crit focus-visible:border-crit"
              : "border-line hover-fine:border-ember/60 focus-visible:border-ember",
            className,
          ].join(" ")}
          {...props}
        />
        {/* Traço de foco: desenha da esquerda, confirma onde o cursor está. */}
        <span
          aria-hidden="true"
          className={[
            "pointer-events-none absolute inset-x-px bottom-0 h-px origin-left scale-x-0",
            "transition-[scale] duration-(--motion-dur-2) ease-out",
            "peer-focus-visible:scale-x-100 motion-reduce:transition-none",
            error ? "bg-crit" : "bg-ember-hot",
          ].join(" ")}
        />
        </div>
        {showHint ? (
          <p id={hintId} className="font-mono text-xs text-text-dim">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="font-mono text-xs text-crit">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
