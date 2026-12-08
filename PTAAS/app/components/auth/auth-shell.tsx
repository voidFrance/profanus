import type { ReactNode } from "react";
import Link from "next/link";
import { SysClock } from "@/components/hud/sys-clock";
import { AuthBackdrop } from "@/components/fx/auth-backdrop";
import { ThemeToggle } from "@/components/ui/theme";
import { PublicFooter } from "./public-footer";

interface AuthShellProps {
  children: ReactNode;
}

/**
 * Moldura dos ecrãs de entrada: campo void-950 com grão, sem nav. Uma banda
 * "> ACESSO_" com a hora do sistema encima o painel; o rodapé é o das páginas
 * públicas e a marca vive dentro do painel.
 */
export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip bg-void-950 text-alabaster-100">
      <AuthBackdrop />
      <main
        id="conteudo"
        className="flex flex-1 items-center justify-center px-4 py-8 md:px-6 md:py-13"
      >
        <div className="flex w-full max-w-[420px] flex-col items-stretch">
          <Link
            href="/"
            className="mb-3 inline-flex min-h-9 w-fit items-center gap-2 border border-void-700 bg-void-900 px-3 font-mono text-micro uppercase text-alabaster-300 transition-[border-color,color] duration-140 ease-smooth hover:border-ember hover:text-alabaster-100 active:translate-y-px"
          >
            <span aria-hidden="true">←</span>
            Voltar ao início
          </Link>
          <div className="flex items-center justify-between gap-3 border border-b-0 border-void-700 bg-void-900 px-3 py-2">
            <p className="hud-micro text-ember-text">
              &gt; ACESSO<span aria-hidden="true" className="cursor-blink ml-1 h-3" />
            </p>
            <SysClock className="hud-micro tabular-nums" />
          </div>
          {children}
          <ThemeToggle className="mt-5 self-end" />
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
