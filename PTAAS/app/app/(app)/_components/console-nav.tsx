"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Wordmark } from "@/components/brand/wordmark";
import { Kbd } from "@/components/ui/kbd";
import { ShortcutsHelp } from "./shortcuts-help";
import { useConsoleShortcuts } from "./use-console-shortcuts";
import { EASE_SMOOTH } from "@/lib/motion";

const LINKS = [
  { href: "/dashboard", prefix: "/dashboard", label: "Painel", keys: "g d" },
  { href: "/assets", prefix: "/assets", label: "Alvos", keys: "g a" },
  { href: "/runs", prefix: "/runs", label: "Varreduras", keys: "g r" },
  { href: "/findings", prefix: "/findings", label: "Achados", keys: "g f" },
  { href: "/creditos", prefix: "/creditos", label: "Créditos", keys: "g c" },
] as const;

interface ConsoleNavProps {
  orgName: string;
}

function isActive(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Barra de navegação do console: marca, cinco secções com atalho `g` + tecla,
 * organização, sair e a lista de atalhos. Abaixo de 1024px colapsa para marca + menu.
 */
export function ConsoleNav({ orgName }: ConsoleNavProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButtonRef = useRef<HTMLButtonElement | null>(null);
  const reduced = useReducedMotion();

  const toggleHelp = useCallback(() => setHelpOpen((value) => !value), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  useConsoleShortcuts(toggleHelp);

  useEffect(() => {
    setMenuOpen(false);
    setHelpOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const focus =
    "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember-hot";
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-void-700 bg-void-950">
      <div className="mx-auto w-full max-w-[1280px]">
        <div className="flex h-12 items-stretch justify-between border-x border-void-700">
          <Link
            href="/dashboard"
            aria-label="PROFANUS — painel"
            className={`flex shrink-0 items-center gap-3 border-r border-void-700 px-4 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-850 ${focus}`}
          >
            <span
              aria-hidden="true"
              className="grid size-6 place-items-center bg-ember font-display text-micro font-bold leading-none text-on-ember after:content-['P']"
            />
            <Wordmark size={104} className="hidden min-[520px]:block" />
          </Link>

          <nav
            aria-label="Navegação do console"
            className="hidden items-stretch min-[1024px]:flex"
          >
            {LINKS.map((link, index) => {
              const active = isActive(pathname, link.prefix);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={`${link.label} (${link.keys})`}
                  aria-current={active ? "page" : undefined}
                  className={[
                    "flex items-center gap-2 border px-4 font-mono text-micro font-medium uppercase transition-colors duration-(--motion-dur-2) ease-smooth",
                    focus,
                    active
                      ? "border-ember bg-ember-wash text-ember-text"
                      : "border-transparent border-r-void-700 text-alabaster-300 hover-fine:bg-void-850 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  <span aria-hidden="true" className="tabular-nums text-alabaster-400">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span>{link.label}</span>
                  <span aria-hidden="true" className="hidden min-[1280px]:inline-flex">
                    <Kbd>{link.keys}</Kbd>
                  </span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-stretch">
            <span
              className="hidden max-w-40 items-center truncate border-l border-void-700 px-4 font-mono text-micro font-medium uppercase text-alabaster-400 min-[1024px]:flex"
              title={orgName}
            >
              {orgName}
            </span>
            <button
              ref={helpButtonRef}
              type="button"
              aria-label="Atalhos de teclado"
              aria-expanded={helpOpen}
              aria-controls={helpOpen ? "console-shortcuts" : undefined}
              onClick={toggleHelp}
              className={`inline-flex w-12 items-center justify-center border-l border-void-700 font-mono text-body text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-850 hover-fine:text-alabaster-100 ${focus}`}
            >
              ?
            </button>
            <div className="hidden items-center border-l border-void-700 px-3 min-[1024px]:flex">
              <LogoutButton />
            </div>
            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="console-menu"
              onClick={() => setMenuOpen((value) => !value)}
              className={`inline-flex items-center border-l border-void-700 px-4 font-mono text-micro font-medium uppercase text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-850 hover-fine:text-alabaster-100 min-[1024px]:hidden ${focus}`}
            >
              {menuOpen ? "Fechar" : "Menu"}
            </button>
          </div>
        </div>

        {helpOpen ? (
          <div id="console-shortcuts">
            <ShortcutsHelp onClose={closeHelp} returnFocusTo={helpButtonRef} />
          </div>
        ) : null}

        <AnimatePresence>
          {menuOpen ? (
            <motion.div
              id="console-menu"
              initial={reduced ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduced ? 0 : 0.14, ease: EASE_SMOOTH }}
              className="border-x border-t border-void-700 bg-void-900 min-[1024px]:hidden"
            >
              <nav aria-label="Navegação do console" className="flex flex-col">
                {LINKS.map((link, index) => {
                  const active = isActive(pathname, link.prefix);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "flex items-center gap-3 border-b border-void-700 px-4 py-3 font-mono text-micro font-medium uppercase transition-colors duration-(--motion-dur-2) ease-smooth",
                        focus,
                        active
                          ? "bg-ember-wash text-ember-text"
                          : "text-alabaster-300 hover-fine:bg-void-850 hover-fine:text-alabaster-100",
                      ].join(" ")}
                    >
                      <span aria-hidden="true" className="tabular-nums text-alabaster-400">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      {link.label}
                    </Link>
                  );
                })}
              </nav>
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span
                  className="min-w-0 truncate font-mono text-micro font-medium uppercase text-alabaster-400"
                  title={orgName}
                >
                  {orgName}
                </span>
                <LogoutButton />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </header>
  );
}
