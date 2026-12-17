import Link from "next/link";

export function PublicFooter() {
  return (
    <footer className="border-t border-void-700 bg-void-950">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-5 py-8 lg:px-8 lg:flex-row lg:items-center lg:justify-between">
        <p className="font-text text-sm text-alabaster-400">
          © 2026 Profanus · apenas superfícies com posse comprovada.
        </p>
        <nav aria-label="Rodapé" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link
            href="/precos"
            className="inline-flex min-h-11 items-center font-text text-sm text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Preços
          </Link>
          <Link
            href="/docs"
            className="inline-flex min-h-11 items-center font-text text-sm text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Documentação
          </Link>
          <Link
            href="/termos"
            className="inline-flex min-h-11 items-center font-text text-sm text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Termos
          </Link>
          <Link
            href="/privacidade"
            className="inline-flex min-h-11 items-center font-text text-sm text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Privacidade
          </Link>
          <Link
            href="/seguranca"
            className="inline-flex min-h-11 items-center font-text text-sm text-alabaster-300 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Segurança
          </Link>
        </nav>
      </div>
    </footer>
  );
}
