import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { SysClock } from "@/components/hud/sys-clock";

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
  return (
    <header className={["fixed inset-x-0 top-0 z-40 border-b border-void-700 bg-void-950", className].filter(Boolean).join(" ")}>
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
            className="group flex items-center gap-2 border-l border-ember bg-ember px-4 font-mono text-micro font-medium uppercase text-on-ember outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:bg-blood active:text-alabaster-100 sm:px-5"
          >
            Pedir varredura
            <span
              aria-hidden="true"
              className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
            >
              ↗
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
