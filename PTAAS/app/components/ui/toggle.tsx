"use client";

import { forwardRef, type ButtonHTMLAttributes } from "react";

export interface ToggleProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string | undefined;
}

export const Toggle = forwardRef<HTMLButtonElement, ToggleProps>(
  function Toggle(
    {
      checked,
      onCheckedChange,
      label,
      disabled,
      onClick,
      className = "",
      ...props
    },
    ref,
  ) {
    return (
      <button
        ref={ref}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-state={checked ? "checked" : "unchecked"}
        disabled={disabled}
        onClick={(e) => {
          onClick?.(e);
          if (!e.defaultPrevented && !disabled) {
            onCheckedChange(!checked);
          }
        }}
        className={[
          "group relative inline-flex h-5 w-9 shrink-0 items-center rounded-none border p-0.5",
          "after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']",
          "transition-colors duration-(--motion-dur-2) ease-smooth cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember",
          "disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-850",
          checked
            ? "border-ember bg-ember-wash"
            : "border-line-ui bg-void-900 hover-fine:not-disabled:border-text-meta",
          className,
        ].join(" ")}
        {...props}
      >
        <span
          aria-hidden="true"
          className={[
            "block size-3.5 rounded-none transition-[translate,background-color] duration-(--motion-dur-2) ease-snap motion-reduce:transition-none",
            checked
              ? "translate-x-4 bg-ember"
              : "translate-x-0 bg-text-meta group-disabled:bg-void-600",
          ].join(" ")}
        />
      </button>
    );
  },
);
