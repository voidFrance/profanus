import type { ReactNode } from "react";

/** Erro de formulário. Uma frase, sem detalhe técnico e sem stack. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="border border-crit border-l-2 bg-void-900 px-3 py-2 font-mono text-body text-crit"
    >
      {children}
    </p>
  );
}
