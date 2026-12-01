"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Kbd } from "@/components/ui/kbd";

const ROW_LINK = "[data-run-link]";

/** j/k movem o foco entre as linhas; Enter abre a linha focada (link nativo). */
export function RunsKeyboardNav({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "j" && event.key !== "k") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) {
        return;
      }

      const root = rootRef.current;
      if (!root) return;
      const links = Array.from(root.querySelectorAll<HTMLAnchorElement>(ROW_LINK));
      if (links.length === 0) return;

      event.preventDefault();
      const current = links.indexOf(document.activeElement as HTMLAnchorElement);
      let next: number;
      if (current === -1) {
        next = event.key === "j" ? 0 : links.length - 1;
      } else {
        next =
          event.key === "j"
            ? Math.min(current + 1, links.length - 1)
            : Math.max(current - 1, 0);
      }
      const link = links[next];
      link?.focus();
      link?.scrollIntoView({ block: "nearest" });
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="space-y-3">
      <p className="flex flex-wrap items-center gap-2 text-micro text-alabaster-400">
        <Kbd>j</Kbd>
        <Kbd>k</Kbd>
        <span>navegar</span>
        <span aria-hidden="true">·</span>
        <Kbd>Enter</Kbd>
        <span>abrir</span>
      </p>
      <div ref={rootRef}>{children}</div>
    </div>
  );
}
