import type { ReactNode } from "react";

/** Erro de formulário. Uma frase, sem detalhe técnico e sem stack. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-crit/40 bg-crit/10 px-3 py-2 text-[13px] leading-relaxed text-crit"
    >
      {children}
    </p>
  );
}
