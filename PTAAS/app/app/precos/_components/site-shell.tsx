import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { PublicFooter } from "@/components/auth/public-footer";

/**
 * Moldura das páginas públicas de planos e documentação: o mesmo dock em
 * pílula e o mesmo rodapé mínimo dos ecrãs de entrada. Os dois links são os
 * destes ecrãs; o orçamento continua a ser 2 links + 2 acções.
 */

const NAV = [
  { key: "precos", label: "Preços", href: "/precos" },
  { key: "docs", label: "Documentação", href: "/docs" },
] as const;

export interface SiteShellProps {
  current: "precos" | "docs";
  children: ReactNode;
}

export function SiteShell({ current, children }: SiteShellProps) {
  return (
    <div className="relative flex min-h-dvh flex-col bg-void-950 text-alabaster-100">
      <header className="fixed inset-x-0 top-3.5 z-40 px-4">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center justify-between gap-2 rounded-xl border border-void-700/80 bg-void-900/75 px-2.5 backdrop-blur-[6px] max-[1023px]:backdrop-blur-none">
          <Link
            href="/"
            aria-label="Profanus — início"
            className="flex shrink-0 items-center gap-2.5 rounded-lg px-1 py-1 transition-opacity duration-(--motion-dur-2) ease-out hover-fine:opacity-85"
          >
            <span
              aria-hidden="true"
              className="grid size-7 place-items-center rounded-sm bg-ember font-sans text-[15px] font-semibold leading-none text-on-ember"
            >
              P
            </span>
            <Wordmark size={104} className="hidden min-[700px]:block" />
          </Link>

          <nav aria-label="Principal" className="hidden items-center gap-1 min-[700px]:flex">
            {NAV.map((item) => {
              const isCurrent = item.key === current;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  aria-current={isCurrent ? "page" : undefined}
                  className={[
                    "rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-(--motion-dur-2) ease-out",
                    isCurrent
                      ? "bg-void-850 text-alabaster-100"
                      : "text-alabaster-300 hover-fine:bg-void-850/70 hover-fine:text-alabaster-100",
                  ].join(" ")}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-1.5">
            <Link
              href="/login"
              className="inline-flex h-11 items-center rounded-md px-3 text-[13px] font-medium text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-void-850 hover-fine:text-alabaster-100 min-[700px]:h-[34px]"
            >
              Entrar
            </Link>
            <Link
              href="/#pedido"
              className="glare inline-flex h-11 items-center rounded-md border border-ember bg-ember px-3.5 text-[13px] font-medium text-on-ember transition-[transform,background-color] duration-(--motion-dur-hover) ease-out hover-fine:-translate-y-px active:translate-y-0 min-[700px]:h-[34px]"
            >
              Pedir varredura
            </Link>
          </div>
        </div>
      </header>

      <main id="conteudo" className="flex-1">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
