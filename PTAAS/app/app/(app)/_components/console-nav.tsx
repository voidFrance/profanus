"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { LogoutButton } from "@/components/auth/logout-button";
import { Wordmark } from "@/components/brand/wordmark";
import { CommandPalette } from "./command-palette";

const LINKS = [
  { href: "/dashboard", prefix: "/dashboard", label: "Painel" },
  { href: "/assets", prefix: "/assets", label: "Alvos" },
  { href: "/runs", prefix: "/runs", label: "Runs" },
  { href: "/findings", prefix: "/findings", label: "Achados" },
] as const;

interface ConsoleNavProps {
  orgName: string;
}

function isActive(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * A pílula do nav da landing, no registo do console: marca, quatro secções,
 * organização real e sair. Abaixo de 860px colapsa para marca + menu.
 */
export function ConsoleNav({ orgName }: ConsoleNavProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="fixed inset-x-0 top-3.5 z-50 px-4">
      <div className="mx-auto w-full max-w-[1180px]">
        <div className="flex h-14 items-center justify-between gap-2 rounded-xl border border-void-700/80 bg-void-900/75 px-2.5 backdrop-blur-[6px] max-[1023px]:backdrop-blur-none">
          <Link
            href="/dashboard"
            aria-label="Profanus — painel"
            className="flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 transition-opacity duration-(--motion-dur-2) ease-out hover-fine:opacity-85"
          >
            <span
              aria-hidden="true"
              className="grid size-7 place-items-center rounded-sm bg-ember font-sans text-[15px] font-semibold leading-none text-on-ember"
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
                  aria-current={active ? "page" : undefined}
                  className={[
                    "relative rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-(--motion-dur-2) ease-out",
                    active
                      ? "text-alabaster-100"
                      : "text-alabaster-300 hover-fine:bg-void-850/70 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  {active ? (
                    reduced ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 rounded-md bg-void-850 shadow-[inset_0_-1px_0_var(--color-ember)]"
                      />
                    ) : (
                      <motion.span
                        aria-hidden="true"
                        layoutId="console-nav-active"
                        className="absolute inset-0 rounded-md bg-void-850 shadow-[inset_0_-1px_0_var(--color-ember)]"
                        transition={{
                          type: "spring",
                          stiffness: 400,
                          damping: 40,
                          restDelta: 0.5,
                        }}
                      />
                    )
                  ) : null}
                  <span className="relative">{link.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-1.5 min-[860px]:ml-0">
            <CommandPalette />
            <div className="hidden shrink-0 items-center gap-1.5 min-[860px]:flex">
              <span
                className="max-w-40 truncate px-2 text-[12px] text-alabaster-400"
                title={orgName}
              >
                {orgName}
              </span>
              <LogoutButton />
            </div>
          </div>

          <button
            type="button"
            aria-expanded={open}
            aria-controls="console-menu"
            onClick={() => setOpen((value) => !value)}
            className="inline-flex h-9 items-center rounded-md border border-void-700 bg-void-850/60 px-3 font-mono text-[11px] uppercase tracking-[0.14em] text-alabaster-300 transition-colors duration-(--motion-dur-2) hover-fine:border-void-600 hover-fine:text-alabaster-100 min-[860px]:hidden"
          >
            {open ? "Fechar" : "Menu"}
          </button>
        </div>

        <AnimatePresence>
          {open ? (
            <motion.div
              id="console-menu"
              initial={reduced ? false : { opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
              transition={{ duration: reduced ? 0 : 0.2, ease: [0.23, 1, 0.32, 1] }}
              style={{ transformOrigin: "top center" }}
              className="mt-2 rounded-xl border border-void-700/80 bg-void-900/95 p-2 shadow-md backdrop-blur-[6px] min-[860px]:hidden"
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
                      "rounded-md px-3 py-2.5 text-sm font-medium transition-colors duration-(--motion-dur-2)",
                      active
                        ? "bg-void-850 text-alabaster-100"
                        : "text-alabaster-300 hover-fine:bg-void-850/70 hover-fine:text-alabaster-100",
                    ].join(" ")}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-2 flex items-center justify-between gap-3 border-t border-void-700 px-2 pt-3">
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
