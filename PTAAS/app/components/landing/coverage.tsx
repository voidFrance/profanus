import type { CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";

const TESTED = [
  "Superfície HTTP, rotas e parâmetros documentados.",
  "Autenticação, sessão e autorização entre organizações.",
  "Injeção e parsing: SQL, comandos, templates e XML.",
  "Lógica de negócio, idempotência e corridas.",
  "Dependências expostas e configuração de borda.",
] as const;

const EXCLUDED = [
  "Engenharia social, phishing e acesso físico.",
  "Exploração destrutiva, negação de serviço e força bruta sustentada.",
  "Engenharia reversa de binários, aplicativos móveis e firmware.",
  "Redes internas e qualquer alvo sem posse comprovada.",
] as const;

/** Cobertura e limites: duas colunas sobre void, "+" ember-text e "×" a400. */
export function Coverage() {
  return (
    <SectionShell id="cobertura" titleId="cobertura-title" className="border-t border-void-700">
      <h2
        id="cobertura-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="max-w-3xl text-balance font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        O que testamos.
        <span className="block text-ember-text">E o que fica de fora.</span>
      </h2>
      <p
        data-reveal
        style={{ "--d": 2 } as CSSProperties}
        className="mt-5 max-w-2xl text-pretty text-body text-alabaster-300"
      >
        A varredura cobre o que pode ser verificado sem escrever no seu
        sistema. Se um teste exigir efeito colateral, ele não roda.
      </p>

      <div className="mt-8 grid gap-px border border-void-700 bg-void-700 md:grid-cols-2">
        <div data-reveal style={{ "--d": 3 } as CSSProperties} className="bg-void-950 p-4 sm:p-8">
          <h3 className="font-mono text-micro font-medium uppercase text-alabaster-100">O que testamos</h3>
          <ul className="mt-5 space-y-3">
            {TESTED.map((item) => (
              <li key={item} className="flex gap-3 text-body text-alabaster-100">
                <span aria-hidden="true" className="w-3 shrink-0 font-mono text-ember-text">+</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div data-reveal style={{ "--d": 4 } as CSSProperties} className="bg-void-950 p-4 sm:p-8">
          <h3 className="font-mono text-micro font-medium uppercase text-alabaster-300">E o que fica de fora</h3>
          <ul className="mt-5 space-y-3">
            {EXCLUDED.map((item) => (
              <li key={item} className="flex gap-3 text-body text-alabaster-300">
                <span aria-hidden="true" className="w-3 shrink-0 font-mono text-alabaster-400">×</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 border-t border-void-700 pt-4 font-mono text-micro text-alabaster-400">
            Sem varredura destrutiva, sem credential stuffing, sem
            post-exploitation fora do escopo autorizado.
          </p>
        </div>
      </div>
    </SectionShell>
  );
}
