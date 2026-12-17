"use client";

import {
  createContext,
  use,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";

export type Theme = "dark" | "light";

const ThemeContext = createContext<Theme>("dark");

/** Aplica o tema no <html> e persiste a escolha para o próximo request. */
function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle("theme-light", theme === "light");
  root.dataset.theme = theme;
  document.cookie = `pf-theme=${theme}; path=/; max-age=31536000; samesite=lax`;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", theme === "light" ? "#d4cec5" : "#0a0909");
}

export function ThemeProvider({
  initialTheme,
  children,
}: {
  initialTheme: Theme;
  children: ReactNode;
}) {
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const router = useRouter();

  const select = (next: Theme) => {
    if (next === theme) return;
    setTheme(next);
    applyTheme(next);
    // O cookie já está escrito: o refresh só re-renderiza no servidor com o
    // tema certo, sem flash e sem depender de script inline.
    router.refresh();
  };

  return (
    <ThemeContext value={theme}>
      <ThemeActions value={select}>{children}</ThemeActions>
    </ThemeContext>
  );
}

const ThemeActions = createContext<(theme: Theme) => void>(() => {});

/** Seletor Escuro/Claro do console e das telas de acesso. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const theme = use(ThemeContext);
  const select = use(ThemeActions);
  const labelId = useId();
  const refs = useRef<Record<Theme, HTMLButtonElement | null>>({
    dark: null,
    light: null,
  });
  const options: readonly Theme[] = ["dark", "light"];
  const labels: Record<Theme, string> = { dark: "Escuro", light: "Claro" };

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : options.length - 1;
    const next = options[(index + step) % options.length] ?? "dark";
    select(next);
    refs.current[next]?.focus();
  }

  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span
        id={labelId}
        className="font-mono text-micro font-medium uppercase text-alabaster-400 max-[359px]:sr-only"
      >
        Tema
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className="inline-flex min-h-11 items-center border border-void-700 bg-void-900 p-0.5"
      >
        {options.map((value, index) => {
          const active = value === theme;
          return (
            <button
              key={value}
              ref={(el) => {
                refs.current[value] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => select(value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={[
                "min-h-11 px-3 font-mono text-micro font-medium uppercase transition-colors duration-(--motion-dur-2) ease-smooth focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
                active
                  ? "bg-ember-wash text-text-primary"
                  : "text-text-meta hover-fine:text-text-primary",
              ].join(" ")}
            >
              {labels[value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
export function ThemeSwitch() {
  const theme = use(ThemeContext);
  const select = use(ThemeActions);
  const dark = theme === "dark";
  return (
    <button type="button" className="pf-theme-switch" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={() => select(dark ? "light" : "dark")}>
      <svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" fill="none" aria-hidden="true">
        {dark ? <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></> : <path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>}
      </svg>
    </button>
  );
}
