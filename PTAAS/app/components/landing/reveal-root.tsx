"use client";

import { useEffect, useLayoutEffect } from "react";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

/**
 * Liga o reveal da landing: marca `reveal-ready` no <html> (sem JS a classe
 * não existe e todo o conteúdo fica visível) e revela cada `[data-reveal]` (via `data-in`, que o React não sobrescreve) uma
 * única vez, ao entrar na viewport. `data-instant` revela no mount; `data-inview` só recebe `data-in`, sem estilo de reveal.
 */
export function RevealRoot() {
  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.add("reveal-ready");

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.setAttribute("data-in", "");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" },
    );

    const viewportBottom = window.innerHeight * 0.92;
    const targets = document.querySelectorAll<HTMLElement>("[data-reveal], [data-inview]");
    for (const el of targets) {
      if (el.hasAttribute("data-instant")) {
        el.setAttribute("data-in", "");
        continue;
      }
      const rect = el.getBoundingClientRect();
      // Sem caixa (display: none) o observer nunca dispara: não há o que revelar.
      const hasBox = rect.width > 0 || rect.height > 0;
      if (!hasBox || (rect.top < viewportBottom && rect.bottom > 0)) {
        el.setAttribute("data-in", "");
        continue;
      }
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  return null;
}
