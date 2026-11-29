import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { ScrollRuler } from "@/components/site/scroll-ruler";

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

/**
 * Nav dock v2 — pílula fixa a 14px, 2 links centrais e 2 acções.
 * <700px colapsa para marca + CTA. Sem Console nem FAQ (orçamento de ruído).
 */
export function NavDock({ active, className = "" }: NavDockProps) {
  return (
    <header
      className={[
        "fixed inset-x-0 top-3.5 z-40 px-4",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="mx-auto flex h-14 max-w-[1180px] items-center justify-between gap-2 rounded-xl border border-void-700/80 bg-void-900/75 px-2.5 backdrop-blur-[6px] max-[1023px]:backdrop-blur-none">
        <Link
          href="/"
          aria-label="Profanus, início"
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
          {LINKS.map((link) => {
            const isActive = link.key === active;
            return (
              <Link
                key={link.key}
                href={link.href}
                aria-current={isActive ? "location" : undefined}
                className={[
                  "rounded-md px-3 py-2 text-[13px] font-medium transition-colors duration-(--motion-dur-2) ease-out",
                  isActive
                    ? "bg-void-850 text-alabaster-100"
                    : "text-alabaster-300 hover-fine:bg-void-850/70 hover-fine:text-alabaster-100",
                ].join(" ")}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <ScrollRuler />

        <div className="flex shrink-0 items-center gap-1.5">
          <Link
            href="/login"
            className="hidden h-[34px] items-center rounded-md px-3 text-[13px] font-medium text-alabaster-300 transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-void-850 hover-fine:text-alabaster-100 min-[700px]:inline-flex"
          >
            Entrar
          </Link>
          <Link
            href="/registro"
            className="inline-flex h-11 items-center rounded-full bg-alabaster-100 px-4 text-[13px] font-medium text-void-950 transition-transform duration-(--motion-dur-2) ease-out hover-fine:-translate-y-px min-[700px]:h-[34px]"
          >
            Pedir varredura
          </Link>
        </div>
      </div>
    </header>
  );
}
