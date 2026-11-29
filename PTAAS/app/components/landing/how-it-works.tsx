import type { ComponentType } from "react";
import { DiagramOwnership, DiagramProof, DiagramScan } from "@/components/landing/step-diagrams";

const STEPS = [
  {
    title: "Você prova que o domínio é seu",
    body: "Um registro TXT no DNS ou um arquivo em .well-known. Sem essa prova, nenhum pedido sai daqui.",
    Diagram: DiagramOwnership,
  },
  {
    title: "Testamos a superfície exposta",
    body: "Rotas, autenticação, sessão, injeção e lógica de negócio. Sempre em modo leitura e com taxa limitada.",
    Diagram: DiagramScan,
  },
  {
    title: "Você recebe o achado com prova",
    body: "Pedido, resposta, impacto, correção e hash em um arquivo .md. Qualquer pessoa do time consegue reproduzir.",
    Diagram: DiagramProof,
  },
] as const satisfies ReadonlyArray<{ title: string; body: string; Diagram: ComponentType }>;

/** A ordem importa (sem posse não há teste), por isso a lista é numerada. */
export function HowItWorks() {
  return (
    <section
      id="como-funciona"
      aria-labelledby="como-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto grid max-w-[1180px] gap-10 lg:grid-cols-[0.8fr_2fr] lg:gap-16">
        <h2
          id="como-title"
          className="font-display text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-alabaster-100"
        >
          Como funciona
        </h2>

        <ol className="divide-y divide-void-700 border-y border-void-700">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="grid gap-3 py-7 sm:grid-cols-[3rem_1fr_11rem] sm:items-center sm:gap-6"
            >
              <span className="font-display text-2xl font-semibold tabular-nums text-ember-hot">
                {index + 1}
              </span>
              <div>
                <h3 className="font-display text-xl font-semibold tracking-[-0.015em] text-alabaster-100">
                  {step.title}
                </h3>
                <p className="mt-1.5 max-w-[60ch] text-[15px] leading-relaxed text-alabaster-300">
                  {step.body}
                </p>
              </div>
              <div className="sm:justify-self-end">
                <step.Diagram />
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
