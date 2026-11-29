"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { Kbd } from "@/components/ui/kbd";

const GROUPS: ReadonlyArray<{
  title: string;
  items: ReadonlyArray<{ keys: readonly string[]; label: string }>;
}> = [
  {
    title: "Navegação",
    items: [
      { keys: ["g", "d"], label: "Painel" },
      { keys: ["g", "a"], label: "Alvos" },
      { keys: ["g", "r"], label: "Varreduras" },
      { keys: ["g", "f"], label: "Achados" },
      { keys: ["g", "c"], label: "Créditos" },
    ],
  },
  {
    title: "Listas",
    items: [
      { keys: ["j"], label: "Linha seguinte" },
      { keys: ["k"], label: "Linha anterior" },
      { keys: ["↵"], label: "Abrir a linha em foco" },
    ],
  },
  {
    title: "Vista",
    items: [
      { keys: ["v"], label: "Alternar Dev e CEO" },
      { keys: ["?"], label: "Mostrar ou esconder esta lista" },
    ],
  },
];

interface ShortcutsHelpProps {
  onClose: () => void;
  /** Botão que abriu a lista; recebe o foco ao fechar com Esc ou com o botão. */
  returnFocusTo: RefObject<HTMLButtonElement | null>;
}

/** Lista de atalhos: fecha com Esc e com clique fora; foco entra e volta ao gatilho. */
export function ShortcutsHelp({ onClose, returnFocusTo }: ShortcutsHelpProps) {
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
      className="fixed right-4 top-[84px] z-50 w-[min(360px,calc(100vw-2rem))] rounded-lg border border-border-strong bg-surface-elevated p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="text-sm font-medium text-alabaster-100">
          Atalhos de teclado
        </h2>
        <button
          ref={closeRef}
          type="button"
          onClick={() => {
            onCloseRef.current();
            returnFocusTo.current?.focus();
          }}
          className="inline-flex h-7 items-center rounded-[4px] border border-border-hairline px-2 font-mono text-[10.5px] uppercase tracking-[0.12em] text-alabaster-300 transition-colors duration-(--motion-dur-1) ease-out hover-fine:border-border-strong hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
        >
          Fechar <span className="ml-1.5 text-alabaster-400">Esc</span>
        </button>
      </div>

      <div className="mt-4 space-y-4">
        {GROUPS.map((group) => (
          <section key={group.title} aria-label={group.title}>
            <h3 className="font-mono text-[10px] uppercase tracking-[0.14em] text-alabaster-400">
              {group.title}
            </h3>
            <ul className="mt-2 divide-y divide-border-hairline/70">
              {group.items.map((item) => (
                <li
                  key={item.label}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="text-[13px] text-alabaster-300">{item.label}</span>
                  <span className="flex shrink-0 items-center gap-1">
                    {item.keys.map((key, index) => (
                      <span key={`${key}-${index}`} className="flex items-center gap-1">
                        {index > 0 ? (
                          <span aria-hidden="true" className="text-[10px] text-alabaster-400">
                            then
                          </span>
                        ) : null}
                        <Kbd>{key}</Kbd>
                      </span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
