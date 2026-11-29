import { Reveal } from "@/components/landing/motion-primitives";
import { Icon } from "@/components/ui/icon";

const QUESTIONS = [
  {
    question: "O que é testado?",
    answer:
      "Superfície HTTP e APIs, autenticação e sessão, injeção e parsing, lógica de negócio e dependências expostas. Tudo em modo leitura, com taxa limitada.",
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
    <section
      id="perguntas"
      aria-labelledby="perguntas-title"
      className="landing-section relative px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            id="perguntas-title"
            className="text-h2 font-semibold text-alabaster-100"
          >
            Perguntas.{" "}
            <span className="font-serif font-semibold italic text-ember-hot">
              Respostas curtas.
            </span>
          </h2>
        </Reveal>

        <Reveal delay={0.08} className="mt-10 max-w-3xl">
          <div className="faq-list">
            {QUESTIONS.map((item) => (
              <details key={item.question} className="group border-b border-void-700">
                <summary className="faq-summary flex cursor-pointer items-center justify-between gap-6 py-5 text-left text-[15px] font-medium text-alabaster-100 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-ember-hot">
                  <span>{item.question}</span>
                  <Icon name="plus" className="faq-plus size-4 text-ember" />
                </summary>
                <p className="max-w-2xl pb-5 text-sm leading-relaxed text-alabaster-300">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
