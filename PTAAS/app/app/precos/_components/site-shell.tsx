import type { ReactNode } from "react";
import "@/components/landing/landing.css";
import { NavDock } from "@/components/site/nav-dock";
import { PublicFooter } from "@/components/auth/public-footer";
import { Guardian } from "@/components/guardian/guardian";

/**
 * Moldura das páginas públicas de planos e documentação: a mesma navegação
 * da landing, o rodapé compacto e o Guardião com a ajuda desta página.
 */
export interface SiteShellProps {
  current: "precos" | "docs";
  children: ReactNode;
}

export function SiteShell({ current, children }: SiteShellProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-bg text-fg">
      <NavDock active={current} />
      <main id="conteudo" className="flex-1">
        {children}
      </main>
      <PublicFooter />
      <Guardian layout="public" />
    </div>
  );
}

/** Cabeçalho de página pública: título + uma linha, sobre a grelha técnica. */
export function PageIntro({ id, title, lead }: { id: string; title: string; lead: string }) {
  return (
    <section aria-labelledby={id} className="relative isolate overflow-hidden border-b border-border">
      <div aria-hidden="true" className="hero-grid grid-marks pointer-events-none absolute inset-0 -z-10" />
      <div aria-hidden="true" className="surface-heat pointer-events-none absolute inset-0 -z-10 opacity-70" />
      <div className="wrap pb-14 pt-32 sm:pb-16 sm:pt-40">
        <h1 id={id} className="type-wide max-w-4xl text-[length:clamp(2.2rem,5vw,4.2rem)] text-fg">
          {title}
        </h1>
        <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-fg-2">{lead}</p>
      </div>
    </section>
  );
}
