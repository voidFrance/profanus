"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    },
    [],
  );

  async function copy() {
    if (resetTimer.current !== null) {
      clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }

    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }

    if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => {
      setState("idle");
      resetTimer.current = null;
    }, 2000);
  }

  const label = state === "copied" ? "Copiado" : state === "failed" ? "Falhou" : "Copiar";
  const icon =
    state === "copied" ? "check" : state === "failed" ? "x" : "copy";

  return (
    <button
      type="button"
      onClick={copy}
      aria-live="polite"
      className="inline-flex min-h-11 min-w-20 items-center justify-center gap-1.5 border border-line-ui px-2.5 font-mono text-micro font-medium uppercase text-alabaster-300 transition-[color,background-color,border-color,transform] duration-(--motion-dur-1) ease-smooth active:scale-[0.98] motion-reduce:active:scale-100 hover-fine:border-alabaster-400 hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
    >
      <Icon name={icon} className="size-3.5" />
      {label}
    </button>
  );
}
