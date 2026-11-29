"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icon";

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  }

  const label = state === "copied" ? "Copiado" : state === "failed" ? "Falhou" : "Copiar";
  const icon =
    state === "copied" ? "check" : state === "failed" ? "x" : "copy";

  return (
    <button
      type="button"
      onClick={copy}
      aria-live="polite"
      className="inline-flex h-8 min-w-20 items-center justify-center gap-1.5 rounded-md border border-border-strong px-2.5 text-[12.5px] font-medium text-fg-2 transition-[color,border-color,transform] duration-(--motion-dur-1) ease-out active:scale-[0.98] hover-fine:border-fg-3 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <Icon name={icon} className="size-3.5" />
      {label}
    </button>
  );
}
