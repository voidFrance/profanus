"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";

/** Sequências `g` + tecla, dentro de 1,2 s. */
export const NAV_SEQUENCES: Readonly<Record<string, Route>> = {
  d: "/dashboard" as Route,
  a: "/assets" as Route,
  r: "/runs" as Route,
  f: "/findings" as Route,
  c: "/creditos" as Route,
};

const SEQUENCE_WINDOW_MS = 1200;

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

/**
 * Atalhos globais do console: `g d/a/r/f` para navegar e `?` para a lista.
 * Ignorados enquanto se escreve em campos ou com modificadores.
 */
export function useConsoleShortcuts(onToggleHelp: () => void): void {
  const router = useRouter();
  const toggleRef = useRef(onToggleHelp);

  useEffect(() => {
    toggleRef.current = onToggleHelp;
  }, [onToggleHelp]);

  useEffect(() => {
    let armed = false;
    let timer: number | undefined;

    const disarm = () => {
      armed = false;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = undefined;
    };

    const arm = () => {
      disarm();
      armed = true;
      timer = window.setTimeout(disarm, SEQUENCE_WINDOW_MS);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        disarm();
        return;
      }
      if (isEditable(event.target)) {
        disarm();
        return;
      }

      if (event.key === "?") {
        event.preventDefault();
        disarm();
        toggleRef.current();
        return;
      }

      if (event.shiftKey) {
        disarm();
        return;
      }

      const key = event.key.toLowerCase();

      if (armed) {
        const target = NAV_SEQUENCES[key];
        if (target) {
          event.preventDefault();
          disarm();
          router.push(target);
          return;
        }
        if (key === "g") {
          arm();
          return;
        }
        disarm();
        return;
      }

      if (key === "g") arm();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      disarm();
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [router]);
}
