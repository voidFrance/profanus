import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { HazardBand } from "@/components/hud/hazard-band";
import { StatusStrip } from "@/components/hud/status-strip";
import { TerminalCursor } from "@/components/fx/terminal-cursor";

const COLUMNS = [
  {
    title: "Navegação",
    links: [
      { label: "Como funciona", href: "/#como-funciona" },
      { label: "Planos", href: "/#planos" },
      { label: "Perguntas", href: "/#perguntas" },
    ],
  },
  {
    title: "Recursos",
    links: [
      { label: "Documentação", href: "/docs" },
      { label: "Preços", href: "/precos" },
    ],
  },
  {
    title: "Conta",
    links: [
      { label: "Entrar", href: "/login" },
      { label: "Registro", href: "/registro" },
    ],
  },
] as const;

/** Rodapé: colunas de terminal, faixa de estado e a faixa de perigo com "> POSSE PRIMEIRO_". */
export function Footer() {
  return (
    <footer className="relative border-t border-void-700">
      <div className="px-4 py-12 md:px-5 lg:px-8">
        <div className="mx-auto grid max-w-[1280px] gap-8 md:grid-cols-2 lg:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-3">
            <Link href="/" aria-label="Profanus — início" className="inline-flex w-fit items-center">
              <Wordmark size={112} />
            </Link>
            <p className="font-mono text-micro text-alabaster-400">
              © 2026 Profanus · verificação apenas com posse comprovada
            </p>
          </div>

          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title} className="flex flex-col gap-1">
              <h2 className="mb-2 border-t border-void-700 pt-2 font-mono text-micro font-medium uppercase text-alabaster-400">
                {col.title}
              </h2>
              {col.links.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="inline-flex h-9 w-fit items-center font-mono text-micro font-medium uppercase text-alabaster-300 transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:underline hover-fine:decoration-ember"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
        <div className="mx-auto mt-8 max-w-[1280px]">
          <StatusStrip />
        </div>
      </div>

      <HazardBand>
        <span className="inline-flex items-center">
          &gt; POSSE PRIMEIRO
          <TerminalCursor className="ml-1 text-ember" />
        </span>
      </HazardBand>
    </footer>
  );
}
