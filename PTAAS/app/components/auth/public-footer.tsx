import Link from "next/link";

/**
 * Rodapé mínimo e comum aos quatro ecrãs públicos (entrar, criar organização,
 * planos, documentação). Uma linha de prova, dois caminhos.
 */
export function PublicFooter() {
  return (
    <footer className="border-t border-void-800 bg-void-950">
      <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-3 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-mono text-[11px] leading-relaxed text-alabaster-400">
          © 2026 Profanus · apenas superfícies com posse comprovada.
        </p>
        <nav aria-label="Rodapé" className="flex items-center gap-5">
          <Link
            href="/precos"
            className="font-mono text-[11px] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100"
          >
            Preços
          </Link>
          <Link
            href="/docs"
            className="font-mono text-[11px] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100"
          >
            Documentação
          </Link>
        </nav>
      </div>
    </footer>
  );
}
