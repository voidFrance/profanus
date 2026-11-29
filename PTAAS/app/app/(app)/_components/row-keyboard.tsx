"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Lista com navegação `j`/`k`: move o foco entre as linhas marcadas com
 * `data-row-link`. `Enter` abre a linha em foco pelo próprio link.
 */
export function RowKeyboard({
  children,
  className,
}: {
  children: ReactNode;
  className?: string | undefined;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "j" && event.key !== "k") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;

      const root = rootRef.current;
      if (!root) return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }

      // Diálogos abertos têm prioridade sobre a lista por baixo.
      if (document.querySelector('[aria-modal="true"]')) return;

      const links = Array.from(
        root.querySelectorAll<HTMLAnchorElement>("a[data-row-link]"),
      );
      if (links.length === 0) return;

      const current = links.indexOf(document.activeElement as HTMLAnchorElement);
      let next: number;
      if (event.key === "j") {
        next = current < 0 ? 0 : Math.min(links.length - 1, current + 1);
      } else {
        next = current < 0 ? links.length - 1 : Math.max(0, current - 1);
      }

      event.preventDefault();
      links[next]?.focus();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div ref={rootRef} className={className}>
      {children}
    </div>
  );
}
