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
          "group relative inline-flex h-6 w-11 shrink-0 items-center rounded-sm border p-0.5",
          "after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']",
          "transition-colors duration-(--motion-dur-1) ease-out cursor-pointer",
          "disabled:opacity-50 disabled:pointer-events-none",
          checked
            ? "border-ember bg-ember/20"
            : "border-line bg-ink-2 hover-fine:border-ember/60",
          className,
        ].join(" ")}
        {...props}
      >
        <span
          aria-hidden="true"
          className={[
            "block h-4 w-4 rounded-none transition-[translate,scale,background-color] duration-(--motion-dur-2) ease-(--ease-drawer)",
            // Pressionar estica o polegar na direção em que ele vai andar.
            "group-active:scale-x-[1.25]",
            checked
              ? "origin-right translate-x-5 bg-ember-hot"
              : "origin-left translate-x-0 bg-text-dim",
          ].join(" ")}
        />
      </button>
    );
  },
);
