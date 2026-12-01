"use client";

import Link from "next/link";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { useEffect, useRef, useState } from "react";
import { Wordmark } from "@/components/brand/wordmark";
import { SysClock } from "@/components/hud/sys-clock";

const SCROLLED_AT = 24;
const HIDE_AFTER = 120;
/** Movimento mínimo (px) antes de decidir a direção; evita piscar em trackpad. */
const DIRECTION_SLOP = 4;

/** Secções que o nav pode marcar como activas. */
export type NavDockActive = "como-funciona" | "planos";

export interface NavDockProps {
  /** Marca o link correspondente com `aria-current`. */
  active?: NavDockActive | undefined;
  className?: string | undefined;
}

const LINKS = [
  { key: "como-funciona", label: "Como funciona", href: "/#como-funciona" },
  { key: "planos", label: "Planos", href: "/#planos" },
] as const satisfies ReadonlyArray<{
  key: NavDockActive;
  label: string;
  href: "/#como-funciona" | "/#planos";
}>;

const CELL = "flex h-full items-center border-l border-void-700 px-5";

/**
 * Barra superior: células de 64px com divisórias de 1px. Marca, links com
 * "+" entre eles, SIS_HORA (≥1280) e o CTA. <1024: marca + menu (details).
 */
export function NavDock({ active, className = "" }: NavDockProps) {
  const headerRef = useRef<HTMLElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const header = headerRef.current;
    if (!header) return;

    let anchor = window.scrollY;
    let frame = 0;

    const update = (): void => {
      frame = 0;
      const y = window.scrollY;
      setScrolled(y > SCROLLED_AT);

      // Foco ou menu aberto dentro do header: nunca esconder.
      const pinned = header.contains(document.activeElement) || header.querySelector("details[open]") !== null;
      if (pinned || y < HIDE_AFTER) {
        setHidden(false);
        anchor = y;
        return;
      }

      const delta = y - anchor;
      if (Math.abs(delta) <= DIRECTION_SLOP) return;
      setHidden(delta > 0);
      anchor = y;
    };

    const schedule = (): void => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);

  const state = [scrolled ? "is-scrolled" : "", hidden ? "is-hidden" : ""];

  return (
    <header
      ref={headerRef}
      className={["nav-dock fixed inset-x-0 top-0 z-40 border-b border-void-700 bg-void-950", ...state, className].filter(Boolean).join(" ")}
    >
      <div className="flex h-16 items-stretch">
        <Link
          href="/"
          aria-label="PROFANUS — início"
          className="flex shrink-0 items-center gap-3 px-4 outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-void-850 sm:px-8"
        >
          <span
            aria-hidden="true"
            className="grid size-7 place-items-center bg-ember font-display text-body font-bold leading-none text-on-ember after:content-['P']"
          />
          <Wordmark size={104} className="hidden min-[480px]:block" />
        </Link>

        <nav aria-label="Principal" className="hidden items-stretch lg:flex">
          {LINKS.map((link, i) => {
            const isActive = link.key === active;
            return (
              <div key={link.key} className="flex items-stretch">
                {i > 0 ? (
                  <span aria-hidden="true" className="flex items-center px-1 font-mono text-micro text-void-600">
                    +
                  </span>
                ) : null}
                <Link
                  href={link.href}
                  aria-current={isActive ? "location" : undefined}
                  className={[
                    "flex items-center border-b-2 px-4 font-mono text-micro font-medium uppercase outline-offset-[-2px] transition-colors duration-140 ease-smooth",
                    isActive
                      ? "border-ember bg-ember-wash text-ember-text"
                      : "border-transparent text-alabaster-300 hover-fine:bg-void-850 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  {link.label}
                </Link>
              </div>
            );
          })}
        </nav>

        <div className="ml-auto flex items-stretch">
          <p className={`${CELL} hidden min-[1280px]:flex hud-micro tabular-nums`}>
            <span className="mr-2">SIS_HORA</span>
            <SysClock className="text-alabaster-100" />
            <span className="ml-2">UTC</span>
          </p>
          <Link
            href="/login"
            className={`${CELL} hidden font-mono text-micro font-medium uppercase text-alabaster-300 outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-void-850 hover-fine:text-alabaster-100 sm:flex`}
          >
            Entrar
          </Link>
          <Link
            href="/#pedido"
            className="relative isolate group flex items-center gap-2 border-l border-ember bg-ember px-4 font-mono text-micro font-medium uppercase text-on-ember outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:bg-blood active:text-alabaster-100 sm:px-5"
          >
            <SpecularEdge />
            <span className="relative z-[2] inline-flex items-center gap-2">
              Pedir varredura
              <span
                aria-hidden="true"
                className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
              >
                ↗
              </span>
            </span>
          </Link>
          <details className="group relative lg:hidden">
            <summary
              className={`${CELL} h-16 cursor-pointer list-none font-mono text-micro font-medium uppercase text-alabaster-100 outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-void-850 [&::-webkit-details-marker]:hidden`}
            >
              Menu
            </summary>
            <div className="absolute right-0 top-16 w-56 border border-void-700 bg-void-900">
              {LINKS.map((link) => (
                <Link
                  key={link.key}
                  href={link.href}
                  aria-current={link.key === active ? "location" : undefined}
                  className="flex h-11 items-center border-b border-void-700 px-4 font-mono text-micro font-medium uppercase text-alabaster-300 transition-colors duration-140 ease-smooth hover-fine:bg-void-850 hover-fine:text-alabaster-100 aria-[current=location]:text-ember-text"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/login"
                className="flex h-11 items-center px-4 font-mono text-micro font-medium uppercase text-alabaster-300 transition-colors duration-140 ease-smooth hover-fine:bg-void-850 hover-fine:text-alabaster-100"
              >
                Entrar
              </Link>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
