import Link from "next/link";

/** Seno com período 600 em 2400 de largura: qualquer deslocamento de 25% casa. */
const WAVE =
  "M0 20 Q150 6 300 20 T600 20 T900 20 T1200 20 T1500 20 T1800 20 T2100 20 T2400 20";

/**
 * Rodapé mínimo e comum aos quatro ecrãs públicos (entrar, criar organização,
 * planos, documentação). Uma linha de prova, dois caminhos. Duas ondas finas
 * derivam ao fundo, em sentidos opostos; paradas com movimento reduzido.
 */
export function PublicFooter() {
  return (
    <footer className="relative isolate overflow-hidden border-t border-void-700 bg-void-950">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-10">
        <svg
          viewBox="0 0 2400 40"
          preserveAspectRatio="none"
          className="footer-wave absolute bottom-1 left-0 h-6 w-[200%] text-void-600"
        >
          <path d={WAVE} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <svg
          viewBox="0 0 2400 40"
          preserveAspectRatio="none"
          className="footer-wave footer-wave--slow absolute bottom-0 left-0 h-8 w-[200%] text-ember/30"
        >
          <path d={WAVE} fill="none" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
      </div>
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-3 px-4 py-8 md:px-6 lg:px-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="hud-micro normal-case">
          © 2026 Profanus · apenas superfícies com posse comprovada.
        </p>
        <nav aria-label="Rodapé" className="flex flex-wrap items-center gap-x-5 gap-y-2">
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
          <Link
            href="/git-consolida"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Git Consolida
          </Link>
          <Link
            href="/termos"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Termos
          </Link>
          <Link
            href="/privacidade"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Privacidade
          </Link>
          <Link
            href="/seguranca"
            className="hud-micro transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Segurança
          </Link>
        </nav>
      </div>
    </footer>
  );
}
