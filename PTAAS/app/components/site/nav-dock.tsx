"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Onde a pessoa está, para `aria-current`. */
export type NavDockActive = "como-funciona" | "planos" | "precos" | "docs";

export interface NavDockProps {
  active?: NavDockActive | undefined;
  className?: string | undefined;
}

const LINKS: ReadonlyArray<{ key: NavDockActive; label: string; href: string }> = [
  { key: "como-funciona", label: "Como funciona", href: "/#como-funciona" },
  { key: "precos", label: "Planos", href: "/precos" },
  { key: "docs", label: "Documentação", href: "/docs" },
];

/** Símbolo da marca: o "P" em vermelho, quadrado, como no favicon. */
export function BrandMark({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-7 shrink-0 place-items-center rounded-[6px] bg-ember text-[15px] font-semibold leading-none text-on-ember ${className}`}
    >
      P
    </span>
  );
}

export function BrandWord({ className = "" }: { className?: string }) {
  return (
    <span className={`text-[14px] font-semibold tracking-[0.22em] text-fg ${className}`} style={{ fontVariationSettings: '"wdth" 118' }}>
      PROFANUS
    </span>
  );
}

/**
 * Navegação pública: pílula fixa, 3 caminhos + Entrar + a acção principal.
 * Abaixo de 860px vira marca + CTA + botão de menu com uma folha que tem
 * todos os caminhos (antes, em mobile, os links simplesmente sumiam).
 */
export function NavDock({ active, className = "" }: NavDockProps) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const current = (key: NavDockActive) => (key === active || (key === "precos" && active === "planos") ? "page" : undefined);

  return (
    <header className={`fixed inset-x-0 top-3 z-50 px-3 sm:top-4 sm:px-4 ${className}`}>
      <a
        href="#conteudo"
        className="sr-only rounded-md bg-ember px-3 py-2 text-sm font-medium text-on-ember focus:not-sr-only focus:absolute focus:left-4 focus:top-2"
      >
        Pular para o conteúdo
      </a>
      <div className="mx-auto max-w-[1200px] rounded-2xl border border-border/80 bg-surface/85 backdrop-blur-md max-[1023px]:bg-surface/95 max-[1023px]:backdrop-blur-none">
        <div className="flex h-14 items-center justify-between gap-3 pl-3 pr-2">
          <Link
            href="/"
            aria-label="Profanus, início"
            className="flex items-center gap-2.5 rounded-md py-1 pr-1 transition-opacity duration-(--motion-dur-2) hover-fine:opacity-85"
          >
            <BrandMark />
            <BrandWord className="hidden min-[420px]:inline" />
          </Link>

          <nav aria-label="Principal" className="hidden items-center gap-1 min-[860px]:flex">
            {LINKS.map((link) => (
              <Link
                key={link.key}
                href={link.href as Route}
                aria-current={current(link.key)}
                className="rounded-md px-3 py-2 text-[13.5px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg aria-[current=page]:text-fg"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <Link
              href="/login"
              className="hidden h-10 items-center rounded-md px-3 text-[13.5px] font-medium text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg min-[860px]:inline-flex"
            >
              Entrar
            </Link>
            <Link
              href="/registro"
              className="btn btn-primary glare inline-flex h-10 items-center rounded-md border border-ember bg-ember px-4 text-[13.5px] font-medium text-on-ember transition-transform duration-(--motion-dur-hover) hover-fine:-translate-y-px active:translate-y-0"
            >
              Pedir varredura
            </Link>
            <button
              ref={buttonRef}
              type="button"
              aria-expanded={open}
              aria-controls={menuId}
              onClick={() => setOpen((value) => !value)}
              className="grid size-10 place-items-center rounded-md text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:bg-surface-3 hover-fine:text-fg min-[860px]:hidden"
            >
              <span className="sr-only">{open ? "Fechar menu" : "Abrir menu"}</span>
              <svg aria-hidden="true" viewBox="0 0 16 16" className="size-[18px]">
                {open ? (
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                ) : (
                  <path d="M2.5 5h11M2.5 11h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>

        <div
          id={menuId}
          hidden={!open}
          className="border-t border-border px-2 pb-2 pt-1 min-[860px]:hidden"
        >
          <nav aria-label="Principal (menu)" className="flex flex-col">
            {LINKS.map((link) => (
              <Link
                key={link.key}
                href={link.href as Route}
                aria-current={current(link.key)}
                onClick={() => setOpen(false)}
                className="flex h-12 items-center rounded-md px-3 text-[15px] font-medium text-fg-2 hover-fine:bg-surface-3 hover-fine:text-fg aria-[current=page]:text-fg"
              >
                {link.label}
              </Link>
            ))}
            <Link
              href="/login"
              onClick={() => setOpen(false)}
              className="flex h-12 items-center rounded-md px-3 text-[15px] font-medium text-fg-2 hover-fine:bg-surface-3 hover-fine:text-fg"
            >
              Entrar
            </Link>
          </nav>
        </div>
      </div>
    </header>
  );
}
