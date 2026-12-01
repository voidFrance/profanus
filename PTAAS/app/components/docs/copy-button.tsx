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
      className="inline-flex h-8 min-w-20 items-center justify-center gap-1.5 border border-line-ui px-2.5 font-mono text-micro font-medium uppercase text-alabaster-300 transition-[color,background-color,border-color,transform] duration-(--motion-dur-1) ease-smooth active:scale-[0.98] motion-reduce:active:scale-100 hover-fine:border-alabaster-400 hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      <Icon name={icon} className="size-3.5" />
      {label}
    </button>
  );
}
