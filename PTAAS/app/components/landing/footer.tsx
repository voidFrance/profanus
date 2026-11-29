import type { Route } from "next";
import Link from "next/link";
import { BrandMark, BrandWord } from "@/components/site/nav-dock";

export const FOOTER_LINKS: ReadonlyArray<{ label: string; href: string }> = [
  { label: "Como funciona", href: "/#como-funciona" },
  { label: "Planos", href: "/precos" },
  { label: "Documentação", href: "/docs" },
  { label: "Entrar", href: "/login" },
  { label: "Criar organização", href: "/registro" },
];

/**
 * Rodapé da landing: marca, caminhos, a regra de âmbito e o letreiro
 * PROFANUS em contorno, parado. O espaço em baixo deixa o lançador do
 * Guardião sem tapar os links em mobile.
 */
export function Footer() {
  return (
    <footer className="relative overflow-hidden border-t border-border bg-bg pb-24 pt-14 sm:pb-16">
      <div className="wrap grid gap-10 md:grid-cols-[1.2fr_1fr] md:items-start">
        <div>
          <Link href="/" aria-label="Profanus, início" className="inline-flex items-center gap-2.5">
            <BrandMark />
            <BrandWord />
          </Link>
          <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-fg-2">
            Pentest que prova cada achado. Só testamos domínios e IPs com posse comprovada.
          </p>
        </div>
        <nav aria-label="Rodapé">
          <ul className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {FOOTER_LINKS.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href as Route}
                  className="text-[14px] text-fg-2 transition-colors duration-(--motion-dur-2) hover-fine:text-fg"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="wrap mt-12 flex flex-col gap-2 border-t border-border pt-6 text-[13px] text-fg-3 sm:flex-row sm:justify-between">
        <p>© 2026 Profanus</p>
        <p>Fora do âmbito não significa limpo: significa não testado.</p>
      </div>
      <p aria-hidden="true" className="footer-giant pointer-events-none mt-10 select-none text-center">
        PROFANUS
      </p>
    </footer>
  );
}
