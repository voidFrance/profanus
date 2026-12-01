import type { ReactNode } from "react";
import Link from "next/link";
import { SpecularEdge } from "@/components/fx/specular-edge";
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
      <header className="sticky top-0 z-40 border-b border-void-700 bg-void-950">
        <div className="mx-auto flex h-12 max-w-[1280px] items-center justify-between gap-2 px-4 md:px-6 lg:px-8">
          {/* Prompt-line (DESIGN.md §5.2): `profanus@dev:~$ █` — sem pílula */}
          <Link
            href="/"
            aria-label="profanus@dev — início"
            className="flex shrink-0 items-center gap-1.5 font-mono text-body text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            <span className="text-ember-text">profanus@dev</span>
            <span aria-hidden="true">:~$</span>
            <span aria-hidden="true" className="cursor-blink text-alabaster-100" />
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
                    "border-b-2 px-3 py-3 font-mono text-micro font-medium uppercase transition-colors duration-140 ease-smooth",
                    isCurrent
                      ? "border-ember text-ember-text"
                      : "border-transparent text-alabaster-300 hover:bg-void-850 hover:text-alabaster-100",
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
              className="hidden h-8 items-center px-3 font-mono text-micro font-medium uppercase text-alabaster-300 transition-colors duration-140 ease-smooth hover:bg-void-850 hover:text-alabaster-100 min-[700px]:inline-flex"
            >
              Entrar
            </Link>
            <Link
              href="/#pedido"
              className="relative isolate inline-flex h-11 items-center border border-ember bg-ember px-3 font-mono text-micro font-medium uppercase text-on-ember transition-[background-color,color] duration-140 ease-smooth hover:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100 min-[700px]:h-8"
            >
              <SpecularEdge />
              <span className="relative z-[2]">Pedir varredura</span>
            </Link>
          </div>
        </div>

        {/* <700px: a nav e o "Entrar" descem para uma segunda linha, para não transbordar a 370px. */}
        <nav aria-label="Principal (móvel)" className="flex border-t border-void-700 min-[700px]:hidden">
          {[...NAV, { key: "login", label: "Entrar", href: "/login" } as const].map((item) => {
            const isCurrent = item.key === current;
            return (
              <Link
                key={item.key}
                href={item.href}
                aria-current={isCurrent ? "page" : undefined}
                className={[
                  "flex h-11 flex-1 items-center justify-center border-b-2 font-mono text-micro font-medium uppercase transition-colors duration-140 ease-smooth [&+&]:border-l [&+&]:border-l-void-700",
                  isCurrent
                    ? "border-b-ember text-ember-text"
                    : "border-b-transparent text-alabaster-300 hover:bg-void-850 hover:text-alabaster-100",
                ].join(" ")}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="conteudo" className="flex-1">
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
