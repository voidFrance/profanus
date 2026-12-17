import type { ReactNode } from "react";
import { NavDock } from "@/components/site/nav-dock";
import { PublicFooter } from "@/components/auth/public-footer";

export interface SiteShellProps {
  current?: "precos" | "docs";
  children: ReactNode;
}

export function SiteShell({ current, children }: SiteShellProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-void-950 font-text text-alabaster-100">
      <NavDock active={current === "precos" ? "planos" : undefined} />

      <main id="conteudo" className="flex-1 pt-[76px] [overflow-wrap:anywhere]">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
