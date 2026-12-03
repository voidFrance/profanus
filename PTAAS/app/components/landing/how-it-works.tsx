import type { CSSProperties } from "react";
import { ProofLayers } from "./proof-layers";

/**
 * "Como funciona": três passos estáticos (posse → superfície → prova) e, por
 * baixo, a prova em camadas — pedido, resposta e hash que sela, contados com
 * o scroll pelo próprio ProofLayers (reduced-motion: estado final, sem pin).
 */

const STEPS = [
  {
    code: "01 PEDIDO",
    title: "Você pede.",
    body: "Aponta o domínio e paga a varredura. Não há botão de iniciar teste: o pedido entra na fila do operador.",
  },
  {
    code: "02 POSSE",
    title: "Antes, a posse.",
    body: "Um registro TXT em _profanus.loja.exemplo.com.br prova que o domínio é seu. Sem ele, nenhum pedido sai.",
  },
  {
    code: "03 PROVA",
    title: "Depois, a prova.",
    body: "O operador roda a varredura. O que se confirma vira um .md com pedido, resposta, correção e o hash que o sela.",
  },
] as const;

export function HowItWorks() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="como-title"
      className="landing-section relative border-t border-void-700 px-4 md:px-5 lg:px-8"
    >
      <div className="mx-auto w-full max-w-[1280px]">
        <div>
          <h2 id="como-title" data-reveal style={{ "--d": 1 } as CSSProperties} className="font-display text-h2 font-bold uppercase text-alabaster-100">
            Como funciona.
          </h2>
        </div>

        <ol className="mt-5 grid gap-px border border-void-700 bg-void-700 md:mt-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li
              key={s.title}
              className="bg-void-950 p-4 pt-5 sm:p-5"
              data-reveal
              style={{ "--d": i } as CSSProperties}
            >
              <p className="font-mono text-micro font-medium uppercase tabular-nums text-ember-text">{s.code}</p>
              <h3 className="mt-2 font-mono text-h3 text-alabaster-100">{s.title}</h3>
              <p className="mt-2 text-body text-alabaster-300">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-8 md:mt-13">
        <ProofLayers />
      </div>
    </section>
  );
}
