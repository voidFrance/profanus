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
          className="text-[13px] font-medium text-fg-2"
        >
          {label}
          {props.required ? (
            <span aria-hidden="true" className="ml-1 text-accent-fg">
              *
            </span>
          ) : null}
        </label>
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={[
            "h-11 w-full min-w-0 rounded-md border bg-surface px-3 font-mono text-[14px] text-fg",
            "placeholder:text-fg-3",
            "disabled:opacity-50 disabled:cursor-not-allowed",
            "transition-colors duration-(--motion-dur-1) ease-out",
            error
              ? "border-danger focus-visible:border-danger"
              : "border-border hover-fine:border-void-600 focus-visible:border-accent",
            className,
          ].join(" ")}
          {...props}
        />
        {showHint ? (
          <p id={hintId} className="text-[12.5px] leading-relaxed text-fg-3">
            {hint}
          </p>
        ) : null}
        {error ? (
          <p id={errorId} role="alert" className="text-[12.5px] leading-relaxed text-danger">
            {error}
          </p>
        ) : null}
      </div>
    );
  },
);
