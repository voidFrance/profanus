import type { ReactNode } from "react";
import { NavDock } from "@/components/site/nav-dock";
import { PublicFooter } from "@/components/auth/public-footer";

/**
 * Moldura das páginas públicas de planos e documentação: o mesmo NavDock da
 * landing (fixo, 64px) e o rodapé público, que leva a Preços e Documentação.
 */

export interface SiteShellProps {
  current?: "precos" | "docs";
  children: ReactNode;
}

export function SiteShell({ current, children }: SiteShellProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-void-950 text-alabaster-100">
      <NavDock active={current === "precos" ? "planos" : undefined} />

      <main id="conteudo" className="flex-1">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
