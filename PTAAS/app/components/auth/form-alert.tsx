import type { ReactNode } from "react";

/** Erro de formulário. Uma frase, sem detalhe técnico e sem stack. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-md border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-[13.5px] leading-relaxed text-danger"
    >
      {children}
    </p>
  );
}
