"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BrandLockup } from "@/components/auth/brand-lockup";
import { Icon } from "@/components/ui/icon";
import { ThemeSwitch, ThemeToggle } from "@/components/ui/theme";
import "./nav-dock.css";

export type NavDockActive = "planos";
export interface NavDockProps {
  active?: NavDockActive | undefined;
  className?: string | undefined;
}

const LINKS = [
  { href: "/#como-funciona", label: "Como funciona" },
  { href: "/precos", label: "Planos", id: "planos" },
  { href: "/docs", label: "Documentação" },
  { href: "/#perguntas", label: "FAQ" },
] as const;

export function NavDock({ active, className = "" }: NavDockProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);

  return (
    <header
      className={`pf-nav ${className}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <a href="#conteudo" className="sr-only focus:not-sr-only">Pular para o conteúdo</a>
      <div className="pf-nav-row">
        <BrandLockup onClick={() => setOpen(false)} />

        <nav
          id="pf-links"
          data-open={open}
          aria-label="Principal"
          onClick={(event) => {
            if ((event.target as Element).closest("a")) setOpen(false);
          }}
        >
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="pf-nav-link"
              aria-current={"id" in link && active === link.id ? "page" : undefined}
            >
              {link.label}
            </Link>
          ))}

          <div className="pf-mobile-account">
            <Link href="/login" className="pf-mobile-login">Entrar</Link>
            <Link href="/registro" className="pf-mobile-cta">
              Criar conta
              <Icon name="arrow-right" className="size-4" strokeWidth={2} />
            </Link>
            <ThemeToggle className="pf-mobile-theme" />
          </div>
        </nav>

        <div className="pf-account">
          <ThemeSwitch />
          <Link href="/login" className="pf-login">Entrar</Link>
          <Link href="/registro" className="pf-nav-cta">
            Criar conta
            <Icon name="arrow-right" className="size-4" strokeWidth={2} />
          </Link>
        </div>

        <button
          ref={toggle}
          type="button"
          className="pf-menu"
          aria-expanded={open}
          aria-controls="pf-links"
          aria-label={open ? "Fechar menu" : "Abrir menu"}
          onClick={() => setOpen(!open)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="square" aria-hidden="true">
            <path d={open ? "M5 5l14 14M5 19 19 5" : "M3 7h18M3 12h18M3 17h18"} />
          </svg>
        </button>
      </div>
    </header>
  );
}