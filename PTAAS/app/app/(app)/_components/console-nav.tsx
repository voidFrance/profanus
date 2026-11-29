"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/auth/logout-button";
import { BrandMark, BrandWord } from "@/components/site/nav-dock";
import { Kbd } from "@/components/ui/kbd";
import { GuardianTopbarButton } from "@/components/guardian/guardian-trigger";
import { ShortcutsHelp } from "./shortcuts-help";
import { useConsoleShortcuts } from "./use-console-shortcuts";

type NavIcon = "dashboard" | "assets" | "runs" | "findings";

const LINKS: ReadonlyArray<{ href: string; prefix: string; label: string; keys: string; icon: NavIcon }> = [
  { href: "/dashboard", prefix: "/dashboard", label: "Painel", keys: "g d", icon: "dashboard" },
  { href: "/assets", prefix: "/assets", label: "Alvos", keys: "g a", icon: "assets" },
  { href: "/runs", prefix: "/runs", label: "Varreduras", keys: "g r", icon: "runs" },
  { href: "/findings", prefix: "/findings", label: "Achados", keys: "g f", icon: "findings" },
];

function isActive(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function Glyph({ name }: { name: NavIcon }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  const paths: Record<NavIcon, ReactNode> = {
    dashboard: <path d="M2.5 2.5h4.5v6h-4.5zM9 2.5h4.5v3.5H9zM9 8h4.5v5.5H9zM2.5 10.5h4.5v3H2.5z" {...common} />,
    assets: (
      <>
        <circle cx="8" cy="8" r="5.5" {...common} />
        <circle cx="8" cy="8" r="2" {...common} />
        <path d="M8 1v2.5M8 12.5V15M1 8h2.5M12.5 8H15" {...common} />
      </>
    ),
    runs: (
      <>
        <path d="M8 8l4.2-4.2" {...common} />
        <path d="M13.5 8A5.5 5.5 0 1 1 8 2.5" {...common} />
        <path d="M10.6 8A2.6 2.6 0 1 1 8 5.4" {...common} />
      </>
    ),
    findings: <path d="M8 1.8l5.2 2v4.1c0 3.1-2.2 5.3-5.2 6.3c-3-1-5.2-3.2-5.2-6.3V3.8zM8 5.2v3.3M8 10.6v.1" {...common} />,
  };
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0">
      {paths[name]}
    </svg>
  );
}

interface ConsoleNavProps {
  orgName: string;
}

/**
 * Navegação do console.
 *  - >=1024px: barra lateral fixa (marca, organização, secções com atalho
 *    `g` + tecla, atalhos, sair). O rodapé da barra é o lugar do Guardião.
 *  - <1024px: barra superior com marca, atalhos e menu em folha.
 */
export function ConsoleNav({ orgName }: ConsoleNavProps) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpButtonRef = useRef<HTMLButtonElement | null>(null);
  const helpButtonMobileRef = useRef<HTMLButtonElement | null>(null);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const [helpFrom, setHelpFrom] = useState<"side" | "top">("side");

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
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const navItems = (variant: "side" | "sheet") =>
    LINKS.map((link) => {
      const active = isActive(pathname, link.prefix);
      return (
        <Link
          key={link.href}
          href={link.href as Route}
          title={variant === "side" ? `${link.label} (${link.keys})` : undefined}
          aria-current={active ? "page" : undefined}
          className={[
            "group relative flex items-center gap-3 rounded-md px-3 font-medium transition-colors duration-(--motion-dur-2)",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
            variant === "side" ? "h-10 text-[14px]" : "h-12 text-[15px]",
            active ? "bg-surface-3 text-fg" : "text-fg-2 hover-fine:bg-surface-2 hover-fine:text-fg",
          ].join(" ")}
        >
          {active ? <span aria-hidden="true" className="absolute inset-y-2 left-0 w-[2px] rounded-full bg-ember" /> : null}
          <span className={active ? "text-accent-fg" : "text-fg-3 group-hover:text-fg-2"}>
            <Glyph name={link.icon} />
          </span>
          <span className="flex-1">{link.label}</span>
          {variant === "side" ? (
            <span aria-hidden="true" className="opacity-70">
              <Kbd>{link.keys}</Kbd>
            </span>
          ) : null}
        </Link>
      );
    });

  return (
    <>
      {/* Barra lateral (desktop) */}
      <aside
        aria-label="Console"
        className="fixed inset-y-0 left-0 z-40 hidden w-[248px] flex-col border-r border-border bg-surface lg:flex"
      >
        <div className="flex h-16 items-center px-5">
          <Link
            href="/dashboard"
            aria-label="Profanus, painel"
            className="flex items-center gap-2.5 rounded-md transition-opacity duration-(--motion-dur-2) hover-fine:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <BrandMark />
            <BrandWord className="text-[13px]" />
          </Link>
        </div>

        <div className="mx-3 rounded-lg border border-border bg-bg px-3 py-2.5">
          <p className="text-[11.5px] text-fg-3">Organização</p>
          <p className="truncate text-[13.5px] font-medium text-fg" title={orgName}>
            {orgName}
          </p>
        </div>

        <nav aria-label="Navegação do console" className="mt-4 flex flex-col gap-0.5 px-3">
          {navItems("side")}
        </nav>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-border px-3 pb-[92px] pt-3">
          <button
            ref={helpButtonRef}
            type="button"
            aria-expanded={helpOpen && helpFrom === "side"}
            onClick={() => {
              setHelpFrom("side");
              toggleHelp();
            }}
            className="inline-flex h-9 items-center gap-2 rounded-md px-2.5 text-[13px] text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-2 hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Kbd>?</Kbd>
            Atalhos
          </button>
          <LogoutButton />
        </div>
      </aside>

      {/* Barra superior (mobile/tablet) */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-border bg-surface/95 lg:hidden">
        <div className="flex h-16 items-center justify-between gap-2 px-4 sm:px-6">
          <Link href="/dashboard" aria-label="Profanus, painel" className="flex items-center gap-2.5">
            <BrandMark />
            <BrandWord className="hidden text-[13px] min-[420px]:inline" />
          </Link>
          <div className="flex items-center gap-1.5">
            <GuardianTopbarButton />
            <button
              ref={helpButtonMobileRef}
              type="button"
              aria-label="Atalhos de teclado"
              aria-expanded={helpOpen && helpFrom === "top"}
              onClick={() => {
                setHelpFrom("top");
                toggleHelp();
              }}
              className="hidden size-10 place-items-center rounded-md border border-border text-[14px] text-fg-2 hover-fine:text-fg sm:grid"
            >
              ?
            </button>
            <button
              ref={menuButtonRef}
              type="button"
              aria-expanded={menuOpen}
              aria-controls="console-menu"
              onClick={() => setMenuOpen((value) => !value)}
              className="inline-flex h-10 items-center gap-2 rounded-md border border-border px-3 text-[14px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4">
                {menuOpen ? (
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                ) : (
                  <path d="M2.5 5h11M2.5 11h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                )}
              </svg>
              {menuOpen ? "Fechar" : "Menu"}
            </button>
          </div>
        </div>

        <div id="console-menu" hidden={!menuOpen} className="border-t border-border px-3 pb-3 pt-2">
          <nav aria-label="Navegação do console (menu)" className="flex flex-col gap-0.5">
            {navItems("sheet")}
          </nav>
          <div className="mt-2 flex items-center justify-between gap-3 border-t border-border px-1 pt-3">
            <span className="min-w-0 truncate text-[13px] text-fg-3" title={orgName}>
              {orgName}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>

      {helpOpen ? (
        <div id="console-shortcuts">
          <ShortcutsHelp
            onClose={closeHelp}
            returnFocusTo={helpFrom === "side" ? helpButtonRef : helpButtonMobileRef}
          />
        </div>
      ) : null}
    </>
  );
}
