import Link from "next/link";

/**
 * Rodapé mínimo e comum aos quatro ecrãs públicos (entrar, criar organização,
 * planos, documentação). Uma linha de prova, dois caminhos.
 */
export function PublicFooter() {
  return (
    <footer className="border-t border-void-700 bg-void-950">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-4 py-8 md:px-6 lg:px-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="hud-micro normal-case">
          © 2026 Profanus · apenas superfícies com posse comprovada.
        </p>
        <nav aria-label="Rodapé" className="flex items-center gap-5">
          <Link
            href="/precos"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Preços
          </Link>
          <Link
            href="/docs"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Documentação
          </Link>
        </nav>
      </div>
    </footer>
  );
}
