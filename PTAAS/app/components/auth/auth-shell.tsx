import type { ReactNode } from "react";
import Link from "next/link";
import { Orbit } from "@/components/landing/orbit";
import { ThemeToggle } from "@/components/ui/theme";
import { BrandLockup } from "./brand-lockup";
import { PublicFooter } from "./public-footer";

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip bg-void-950 font-text text-alabaster-100">
      <header className="mx-auto flex min-h-16 border-b border-void-700 sm:min-h-[76px] w-full max-w-[1280px] items-center justify-between gap-3 px-5 lg:px-8">
        <BrandLockup />
        <ThemeToggle />
      </header>
      <main
        id="conteudo"
        className="mx-auto grid w-full max-w-[1280px] flex-1 items-center gap-8 px-5 py-8 sm:py-12 lg:grid-cols-2 lg:px-8"
      >
        <div className="mx-auto w-full min-w-0 max-w-[420px] [overflow-wrap:anywhere] [&_input]:text-[16px]">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center font-mono text-micro uppercase tracking-[0.06em] text-alabaster-300 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
          >
            ← Voltar
          </Link>
          <span aria-hidden="true" className="mb-4 block h-1 w-10 bg-ember" />
          {children}
        </div>
        <div aria-hidden="true" className="pointer-events-none relative hidden w-full min-w-0 max-w-[68svh] justify-self-center lg:block">
          <svg className="absolute inset-0 w-full text-text-meta" viewBox="0 0 640 640" fill="none">
            <path stroke="currentColor" vectorEffect="non-scaling-stroke"
              d="M1 20V1H20M620 1H639V20M639 620V639H620M20 639H1V620" />
          </svg>
          <Orbit />
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
