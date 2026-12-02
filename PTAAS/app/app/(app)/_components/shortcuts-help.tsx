"use client";

import { useEffect, useId, useRef, type RefObject } from "react";

const SHORTCUTS = [
  { sequence: ["g", "d"], description: "Abrir painel" },
  { sequence: ["g", "a"], description: "Abrir alvos" },
  { sequence: ["g", "r"], description: "Abrir varreduras" },
  { sequence: ["g", "f"], description: "Abrir achados" },
  { sequence: ["g", "c"], description: "Abrir créditos" },
  { sequence: ["j"], description: "Focar a linha seguinte" },
  { sequence: ["k"], description: "Focar a linha anterior" },
  { sequence: ["↵"], description: "Abrir a linha em foco" },
  { sequence: ["v"], description: "Alternar entre as vistas Dev e CEO" },
  { sequence: ["?"], description: "Mostrar ou ocultar esta ajuda" },
];

interface ShortcutsHelpProps {
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
}

export function ShortcutsHelp({
  onClose,
  returnFocusTo,
}: ShortcutsHelpProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    closeRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
      returnFocusTo.current?.focus();
    };

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target)) return;
      if (returnFocusTo.current?.contains(target)) return;
      onCloseRef.current();
    };

    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [returnFocusTo]);

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className="fixed right-4 top-16 z-(--z-modal) w-[min(360px,calc(100vw-2rem))] border border-line-ui bg-void-900 p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-body font-medium text-alabaster-100">
          Atalhos de teclado
        </h2>
        <button
          ref={closeRef}
          type="button"
          onClick={() => {
            onCloseRef.current();
            returnFocusTo.current?.focus();
          }}
          className="inline-flex min-h-7 items-center border border-void-700 px-2 font-mono text-micro uppercase text-alabaster-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
        >
          Fechar
        </button>
      </div>
      <ul className="mt-3 divide-y divide-void-700">
        {SHORTCUTS.map(({ sequence, description }) => (
          <li
            key={description}
            className="flex items-center justify-between gap-3 py-2"
          >
            <span className="text-body text-alabaster-300">{description}</span>
            <span className="flex shrink-0 items-center gap-1">
              {sequence.map((key, index) => (
                <span key={`${key}-${index}`} className="flex items-center gap-1">
                  {index > 0 ? (
                    <span aria-hidden="true" className="text-micro text-alabaster-400">
                      depois
                    </span>
                  ) : null}
                  <kbd className="border border-void-700 bg-void-850 px-1.5 py-0.5 font-mono text-micro text-alabaster-100">
                    {key}
                  </kbd>
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
