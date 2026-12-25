import type { CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";

/** Também alimenta o FAQPage da home: o JSON-LD repete o texto visível, letra por letra. */
export const QUESTIONS = [
  {
    question: "O que vem no relatório de pentest?",
    answer:
      "O relatório mostra o que foi verificado e reúne as evidências de cada falha por gravidade. Mesmo quando nenhuma falha aparece, você recebe o registro da cobertura e do horário da verificação.",
  },
  {
    question: "Qual plano atende à minha equipe?",
    answer:
      "O Essencial cobre até 5 alvos, com verificação semanal e histórico de 90 dias. O Contínuo cobre até 20 alvos, com verificação diária e histórico de 180 dias.",
  },
  {
    question: "Posso contar com alguém para acompanhar as correções?",
    answer:
      "No plano Operado, um especialista dedicado revisa as falhas críticas e acompanha as correções com sua equipe. O plano cobre até 100 alvos, com verificações a cada 6 horas.",
  },
  {
    question: "O teste começa assim que eu crio a conta?",
    answer:
      "Não. Depois do cadastro, você confirma que controla o domínio. Só então pode solicitar a verificação.",
  },
] as const;

/** Perguntas: quatro `<details>`, sem acordeão de JavaScript. */
export function Faq() {
  return (
    <SectionShell id="perguntas" titleId="perguntas-title" className="border-t border-void-700">
      <p className="pf-eyebrow">Dúvidas</p>
      <h2
        id="perguntas-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="mt-3 font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        Perguntas frequentes
      </h2>

      <div className="faq-list mt-8 max-w-3xl border-t border-void-700">
        {QUESTIONS.map((item, i) => (
          <details
            key={item.question}
            data-reveal
            style={{ "--d": i } as CSSProperties}
            className="group border-b border-void-700"
          >
            <summary className="faq-summary flex min-h-14 cursor-pointer items-center justify-between gap-6 py-4 text-left font-mono text-h3 text-alabaster-100 outline-offset-[-2px] transition-colors duration-140 ease-smooth hover-fine:text-ember-text">
              <span>{item.question}</span>
              <span
                aria-hidden="true"
                className="faq-plus grid size-6 shrink-0 place-items-center border border-line-ui font-mono text-body leading-none text-ember-text"
              >
                +
              </span>
            </summary>
            <p className="max-w-[72ch] pb-5 text-body text-alabaster-300">{item.answer}</p>
          </details>
        ))}
      </div>
    </SectionShell>
  );
}
