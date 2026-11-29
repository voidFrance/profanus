import type { ReactNode } from "react";
import { PublicFooter } from "./public-footer";

interface AuthShellProps {
  children: ReactNode;
}

/**
 * Moldura dos ecrãs de entrada: obsidiana com calor a subir da base, sem nav
 * e sem CRT. A única acção é o formulário; o rodapé é o mesmo das páginas
 * públicas e a marca vive dentro do painel.
 */
export function AuthShell({ children }: AuthShellProps) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col overflow-x-clip bg-void-950 text-alabaster-100">

      <main
        id="conteudo"
        className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6 sm:py-16"
      >
        {children}
      </main>

      <PublicFooter />
    </div>
  );
}
