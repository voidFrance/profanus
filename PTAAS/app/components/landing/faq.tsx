import type { CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";

/** Também alimenta o FAQPage da home: o JSON-LD repete o texto visível, letra por letra. */
export const QUESTIONS = [
  {
    question: "O que é testado?",
    answer:
      "Superfície HTTP e APIs, autenticação e sessão, injeção e parsing, lógica de negócio e dependências expostas. Tudo em modo leitura, com taxa limitada: se um teste exigir escrever no seu sistema, ele não roda. Sem varredura destrutiva, sem credential stuffing, sem post-exploitation fora do escopo autorizado.",
  },
  {
    question: "Como a posse é confirmada?",
    answer:
      "Com um registro TXT em _profanus.<domínio> ou um arquivo em /.well-known/profanus-verify.txt. Sem posse confirmada, nenhum pedido é enviado.",
  },
  {
    question: "E se não houver achados?",
    answer:
      "A varredura entrega cobertura, horário e hash mesmo sem achado. Ausência de achado é um resultado, não um silêncio.",
  },
  {
    question: "Quem vê a evidência?",
    answer:
      "Só a sua organização. O prazo de retenção depende do plano; o .md é determinístico e pode ser reproduzido.",
  },
] as const;

/** Perguntas: quatro `<details>`, sem acordeão de JavaScript. */
export function Faq() {
  return (
    <SectionShell id="perguntas" titleId="perguntas-title" className="border-t border-void-700">
      <h2
        id="perguntas-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        Perguntas.
        <span className="block text-ember-text">Respostas curtas.</span>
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
