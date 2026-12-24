"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const FLAG = "pf-smooth-hash";

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function scrollBehavior(): ScrollBehavior {
  return reducedMotion() ? "auto" : "smooth";
}

function scrollToHash(hash: string, behavior: ScrollBehavior) {
  const id = decodeURIComponent(hash.slice(1));
  const target = document.getElementById(id);
  if (!target) return;
  target.scrollIntoView({ behavior, block: "start" });
  if (target.hasAttribute("tabindex")) target.focus({ preventScroll: true });
}

/**
 * O clique de âncora rola suave. No Voltar, o smooth do html trava o App Router
 * (a URL muda e a tela anterior não volta): só nesse instante a rolagem fica seca.
 */
export function HashScroll() {
  const pathname = usePathname();

  useEffect(() => {
    function onPop() {
      const root = document.documentElement;
      root.style.scrollBehavior = "auto";
      requestAnimationFrame(() => {
        root.style.scrollBehavior = "";
      });
    }
    window.addEventListener("popstate", onPop, true);
    return () => window.removeEventListener("popstate", onPop, true);
  }, []);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest("a");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      const raw = anchor.getAttribute("href");
      if (!raw || raw.startsWith("mailto:") || raw.startsWith("tel:")) return;
      let url: URL;
      try {
        url = new URL(anchor.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || !url.hash || url.hash === "#") return;
      const id = decodeURIComponent(url.hash.slice(1));
      const target = document.getElementById(id);
      const behavior = scrollBehavior();
      if (url.pathname !== window.location.pathname) {
        if (behavior === "smooth") sessionStorage.setItem(FLAG, url.hash);
        return;
      }
      if (!target) return;
      event.preventDefault();
      scrollToHash(url.hash, behavior);
      const next = `${url.pathname}${url.search}${url.hash}`;
      if (`${window.location.pathname}${window.location.search}${window.location.hash}` !== next) {
        history.pushState(null, "", next);
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  useEffect(() => {
    const hash = sessionStorage.getItem(FLAG);
    if (!hash) return;
    sessionStorage.removeItem(FLAG);
    const behavior = scrollBehavior();
    if (behavior === "smooth") window.scrollTo({ top: 0, behavior: "auto" });
    requestAnimationFrame(() => scrollToHash(hash, behavior));
  }, [pathname]);

  return null;
}
