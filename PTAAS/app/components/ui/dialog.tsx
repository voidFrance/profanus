"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Largura opcional do painel; por omissão, max-w-lg. */
  panelClassName?: string;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

function getFocusable(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => {
      if (el.closest("[hidden],[inert]")) return false;
      if (typeof el.checkVisibility === "function") {
        return el.checkVisibility({ checkVisibilityCSS: true });
      }
      return true;
    },
  );
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  panelClassName,
}: DialogProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  // Mantém o nó montado durante a saída (dur-2) para a animação terminar.
  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(
      () => {
        setMounted(false);
        setClosing(false);
      },
      reduced ? 0 : 200,
    );
    return () => window.clearTimeout(timer);
  }, [open, mounted, reduced]);

  useEffect(() => {
    if (!mounted) return;
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const panel = panelRef.current;
    const first = panel ? getFocusable(panel)[0] : undefined;
    (first ?? panel)?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const nodes = getFocusable(panel);
      if (nodes.length === 0) {
        e.preventDefault();
        panel.focus();
        return;
      }
      const firstNode = nodes[0];
      const lastNode = nodes[nodes.length - 1];
      if (!panel.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? lastNode : firstNode)?.focus();
        return;
      }
      if (e.shiftKey && document.activeElement === firstNode) {
        e.preventDefault();
        lastNode?.focus();
      } else if (!e.shiftKey && document.activeElement === lastNode) {
        e.preventDefault();
        firstNode?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevBodyOverflow;
      const prev = previousFocusRef.current;
      if (prev?.isConnected) prev.focus();
    };
  }, [mounted]);

  if (!mounted || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-void-950/90 p-4 ${closing ? "backdrop-out" : "backdrop-in"}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-state={closing ? "closed" : "open"}
        tabIndex={-1}
        className={`${panelClassName ?? "max-w-lg"} ${closing ? "dialog-out" : "dialog-in"} max-h-[90dvh] w-full overflow-y-auto overscroll-contain chamfer border border-void-600 bg-void-900 p-5 shadow-2xl`}
      >
        <div className="mb-4 flex items-center justify-between border-b border-void-700 pb-3">
          <h2 id={titleId} className="text-micro font-medium uppercase text-text-primary">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => onCloseRef.current()}
            aria-label="Fechar"
            className="inline-flex min-h-8 min-w-8 items-center justify-center rounded-none px-2 py-1 text-micro uppercase text-text-meta transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-800 hover-fine:text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember cursor-pointer"
          >
            [ESC]
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
