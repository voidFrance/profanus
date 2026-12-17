"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { BrandLockup } from "@/components/auth/brand-lockup";
import { ThemeSwitch, ThemeToggle } from "@/components/ui/theme";
import "./nav-dock.css";

export type NavDockActive = "planos";
export interface NavDockProps {
  active?: NavDockActive | undefined;
  className?: string | undefined;
}

export function NavDock({ active, className = "" }: NavDockProps) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <header className={`pf-nav ${className}`} onKeyDown={event => {
      if (event.key === "Escape" && open) {
        setOpen(false);
        toggle.current?.focus();
      }
    }} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <a href="#conteudo" className="sr-only focus:not-sr-only">Pular para o conteúdo</a>
      <div className="pf-nav-row">
        <BrandLockup onClick={() => setOpen(false)} />
        <button ref={toggle} type="button" className="pf-menu" aria-expanded={open} aria-controls="pf-links" aria-label={open ? "Fechar menu" : "Abrir menu"} onClick={() => setOpen(!open)}>
          <svg width="24" height="24" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d={open ? "M5 5l14 14M5 19 19 5" : "M3 8h18M3 16h18"}/></svg>
        </button>
        <nav id="pf-links" data-open={open} aria-label="Principal" onClick={event => {
          if ((event.target as Element).closest("a")) setOpen(false);
        }}>
          <Link href="/#como-funciona">Como funciona</Link>
          <Link href="/precos" aria-current={active ? "page" : undefined}>Planos</Link>
          <Link href="/docs">Documentação</Link>
          <Link href="/#perguntas">FAQ</Link>
          <ThemeToggle className="pf-mobile-theme" />
        </nav>
        <div className="pf-account">
          <ThemeSwitch />
          <Link href="/login">Entrar</Link>
          <Link href="/registro">Criar conta <span aria-hidden="true">↗</span></Link>
        </div>
      </div>
    </header>
  );
}
