import Link from "next/link";

/** Rodapé compacto das páginas públicas internas (entrar, criar, preços, docs). */
export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-bg pb-24 sm:pb-0">
      <div className="wrap flex flex-col gap-3 py-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-[13px] leading-relaxed text-fg-3">
          © 2026 Profanus. Só testamos superfícies com posse comprovada.
        </p>
        <nav aria-label="Rodapé" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link href="/" className="text-[13px] text-fg-3 transition-colors duration-(--motion-dur-2) hover-fine:text-fg">
            Início
          </Link>
          <Link href="/precos" className="text-[13px] text-fg-3 transition-colors duration-(--motion-dur-2) hover-fine:text-fg">
            Planos
          </Link>
          <Link href="/docs" className="text-[13px] text-fg-3 transition-colors duration-(--motion-dur-2) hover-fine:text-fg">
            Documentação
          </Link>
        </nav>
      </div>
    </footer>
  );
}
