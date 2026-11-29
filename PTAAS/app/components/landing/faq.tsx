import { Icon } from "@/components/ui/icon";

const QUESTIONS = [
  {
    question: "O que é testado?",
    answer:
      "Superfície HTTP e APIs, autenticação e sessão, injeção, lógica de negócio e dependências expostas. Tudo em modo leitura, com taxa limitada.",
  },
  {
    question: "Como vocês confirmam que o domínio é meu?",
    answer:
      "Com um registro TXT em _profanus.<domínio> ou um arquivo em /.well-known/profanus-verify.txt. Sem essa confirmação, nenhum pedido é enviado.",
  },
  {
    question: "E se a varredura não encontrar nada?",
    answer:
      "Você recebe a cobertura, o horário e o hash mesmo assim. Não encontrar nada também é um resultado, e fica registrado.",
  },
  {
    question: "Quem vê a evidência?",
    answer:
      "Só a sua organização. O tempo de guarda depende do plano. O arquivo .md é determinístico e pode ser reproduzido.",
  },
] as const;

/** Perguntas: quatro `<details>`, sem acordeão em JavaScript. */
export function Faq() {
  return (
    <section
      id="perguntas"
      aria-labelledby="perguntas-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto grid max-w-[1180px] gap-10 lg:grid-cols-[0.8fr_2fr] lg:gap-16">
        <h2
          id="perguntas-title"
          className="font-display text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-alabaster-100"
        >
          Perguntas frequentes
        </h2>

        <div className="border-t border-void-700">
          {QUESTIONS.map((item) => (
            <details key={item.question} className="group border-b border-void-700">
              <summary className="faq-summary flex cursor-pointer items-center justify-between gap-6 py-5 text-left font-display text-lg font-medium text-alabaster-100 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-ember-hot">
                <span>{item.question}</span>
                <Icon name="plus" className="faq-plus size-4 text-alabaster-400" />
              </summary>
              <p className="max-w-[62ch] pb-5 text-[15px] leading-relaxed text-alabaster-300">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
