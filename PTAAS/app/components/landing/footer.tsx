import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";

const LINKS = [
  { label: "Documentação", href: "/docs" },
  { label: "Preços", href: "/precos" },
  { label: "Entrar", href: "/login" },
] as const;

/** Rodapé mínimo: marca, três caminhos e o aviso de escopo. */
export function Footer() {
  return (
    <footer className="border-t border-void-700 px-5 py-10 sm:px-6">
      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/"
          aria-label="Profanus, início"
          className="inline-flex w-fit items-center"
        >
          <Wordmark size={112} />
        </Link>

        <nav aria-label="Rodapé" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          {LINKS.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="inline-flex min-h-11 items-center text-[14px] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <p className="inline-flex min-h-11 items-center text-[14px] text-alabaster-400">
          © 2026 Profanus. Só testamos domínios com posse comprovada.
        </p>
      </div>
    </footer>
  );
}
