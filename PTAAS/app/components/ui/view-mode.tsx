"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Kbd } from "./kbd";

export type ViewMode = "dev" | "ceo";

const STORAGE_KEY = "pf-view-mode";
const MODES: readonly ViewMode[] = ["dev", "ceo"];
const LABELS: Record<ViewMode, string> = { dev: "Dev", ceo: "CEO" };

interface ViewModeContextValue {
  mode: ViewMode;
  setMode: (mode: ViewMode) => void;
}

const ViewModeContext = createContext<ViewModeContextValue>({
  mode: "dev",
  setMode: () => {},
});

export function ViewModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ViewMode>("dev");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "dev" || stored === "ceo") {
        setModeState(stored);
      }
    } catch {
      // Armazenamento indisponível (janela privada, dados bloqueados): fica no padrão.
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.viewMode = mode;
  }, [mode]);

  const setMode = useCallback((next: ViewMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Sem persistência: a escolha vale só para esta página.
    }
  }, []);

  const value = useMemo(() => ({ mode, setMode }), [mode, setMode]);

  return (
    <ViewModeContext.Provider value={value}>{children}</ViewModeContext.Provider>
  );
}

export function useViewMode(): { mode: ViewMode; setMode: (mode: ViewMode) => void } {
  const { mode, setMode } = useContext(ViewModeContext);
  return { mode, setMode };
}

export function ViewModeSwitch() {
  const { mode, setMode } = useViewMode();
  const buttonRefs = useRef<Record<ViewMode, HTMLButtonElement | null>>({
    dev: null,
    ceo: null,
  });

  useEffect(() => {
    function onKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key !== "v" && event.key !== "V") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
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
      setMode(mode === "dev" ? "ceo" : "dev");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, setMode]);

  function onButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : MODES.length - 1;
    const next = MODES[(index + step) % MODES.length] ?? "dev";
    setMode(next);
    buttonRefs.current[next]?.focus();
  }

  return (
    <div className="inline-flex items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Vista"
        className="inline-flex h-9 items-center rounded-none border border-line-ui bg-void-900 p-0.5"
      >
        {MODES.map((value, index) => {
          const active = value === mode;
          return (
            <button
              key={value}
              ref={(el) => {
                buttonRefs.current[value] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setMode(value)}
              onKeyDown={(event) => onButtonKeyDown(event, index)}
              className={[
                "h-8 rounded-none px-3 text-micro font-medium uppercase transition-colors duration-(--motion-dur-2) ease-smooth focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
                active
                  ? "bg-ember-wash text-text-primary"
                  : "text-text-meta hover-fine:text-text-primary",
              ].join(" ")}
            >
              {LABELS[value]}
            </button>
          );
        })}
      </div>
      <Kbd>v</Kbd>
    </div>
  );
}

export function ModeOnly({ mode, children }: { mode: ViewMode; children: ReactNode }) {
  const { mode: current } = useViewMode();
  if (current !== mode) return null;
  return <>{children}</>;
}
