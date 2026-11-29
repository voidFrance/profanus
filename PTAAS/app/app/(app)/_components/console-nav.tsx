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
 * Pílula de navegação do console: marca, quatro secções com atalho `g` + tecla,
 * organização, sair e a lista de atalhos. Abaixo de 860px colapsa para marca + menu.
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

  return (
    <header className="fixed inset-x-0 top-3.5 z-50 px-4">
      <div className="mx-auto w-full max-w-[1180px]">
        <div className="flex h-14 items-center justify-between gap-2 rounded-xl border border-border-hairline bg-surface-elevated/90 px-2.5 backdrop-blur-[6px] max-[1023px]:backdrop-blur-none">
          <Link
            href="/dashboard"
            aria-label="Profanus — painel"
            className="flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 transition-opacity duration-(--motion-dur-2) ease-out hover-fine:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
          >
            <span
              aria-hidden="true"
              className="grid size-7 place-items-center rounded-[6px] bg-ember font-sans text-[15px] font-semibold leading-none text-on-ember"
            >
              P
            </span>
            <Wordmark size={104} className="hidden min-[520px]:block" />
          </Link>

          <nav
            aria-label="Navegação do console"
            className="hidden items-center gap-0.5 min-[860px]:flex"
          >
            {LINKS.map((link) => {
              const active = isActive(pathname, link.prefix);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  title={`${link.label} (${link.keys})`}
                  aria-current={active ? "page" : undefined}
                  className={[
                    "relative flex h-9 items-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors duration-(--motion-dur-2) ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember",
                    active
                      ? "text-alabaster-100"
                      : "text-alabaster-300 hover-fine:bg-surface-subtle hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  <span>{link.label}</span>
                  <span aria-hidden="true" className="hidden min-[1100px]:inline-flex">
                    <Kbd>{link.keys}</Kbd>
                  </span>
                  {active ? (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 bottom-0 h-px bg-ember"
                    />
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="hidden shrink-0 items-center gap-1.5 min-[860px]:flex">
            <span
              className="max-w-40 truncate px-2 text-[12px] text-alabaster-400"
              title={orgName}
            >
              {orgName}
            </span>
            <LogoutButton />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              ref={helpButtonRef}
              type="button"
              aria-label="Atalhos de teclado"
              aria-expanded={helpOpen}
              aria-controls={helpOpen ? "console-shortcuts" : undefined}
              onClick={toggleHelp}
              className="inline-flex size-9 items-center justify-center rounded-md border border-border-hairline font-mono text-[13px] text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-out hover-fine:border-border-strong hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
            >
              ?
            </button>

            <button
              type="button"
              aria-expanded={menuOpen}
              aria-controls="console-menu"
              onClick={() => setMenuOpen((value) => !value)}
              className="inline-flex h-9 items-center rounded-md border border-border-hairline px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-out hover-fine:border-border-strong hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember min-[860px]:hidden"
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
              initial={reduced ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: [0.23, 1, 0.32, 1] }}
              className="mt-2 rounded-xl border border-border-hairline bg-surface-elevated p-2 min-[860px]:hidden"
            >
              <nav aria-label="Navegação do console" className="flex flex-col">
                {LINKS.map((link) => {
                  const active = isActive(pathname, link.prefix);
                  return (
                    <Link
                      key={link.href}
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "flex items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-(--motion-dur-2) ease-out",
                        active
                          ? "bg-surface-interactive text-alabaster-100"
                          : "text-alabaster-300 hover-fine:bg-surface-subtle hover-fine:text-alabaster-100",
                      ].join(" ")}
                    >
                      {link.label}
                      {active ? <span aria-hidden="true" className="h-px w-6 bg-ember" /> : null}
                    </Link>
                  );
                })}
              </nav>
              <div className="mt-2 flex items-center justify-between gap-3 border-t border-border-hairline px-2 pt-3">
                <span className="min-w-0 truncate text-[12px] text-alabaster-400" title={orgName}>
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
