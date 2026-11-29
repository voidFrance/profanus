import Link from "next/link";

/**
 * Perguntas: `<details>` nativo (acessível sem JS, anuncia o estado aberto).
 * Respostas verificadas contra /docs e as rotas da API.
 */
const QUESTIONS = [
  {
    question: "O que é testado?",
    answer:
      "A superfície HTTP e as APIs do alvo: rotas e parâmetros, dependências e CVE conhecidas, injeção e configuração de borda. Tudo em modo somente leitura e com taxa limitada. Testes de autorização entre contas dependem de contas de teste.",
  },
  {
    question: "Como a posse é confirmada?",
    answer:
      "Com um registro TXT em _profanus.<domínio> (ou no próprio domínio) ou com o arquivo /.well-known/profanus-verify.txt. Sem posse confirmada, nenhum pedido é enviado.",
  },
  {
    question: "E se não houver achados?",
    answer:
      "A varredura entrega a cobertura e o horário mesmo sem achado. Ausência de achado é um resultado, não um silêncio, e não quer dizer que o que ficou fora foi testado.",
  },
  {
    question: "Quem vê a evidência?",
    answer:
      "Só a sua organização: os dados ficam isolados por organização no banco (RLS). O tempo de retenção depende do plano.",
  },
  {
    question: "Posso automatizar com uma chave de API?",
    answer:
      "Sim. Crie a chave em POST /api/keys com a sessão aberta e use Authorization: Bearer <token>. O token completo aparece uma única vez.",
  },
] as const;

export function Faq() {
  return (
    <section id="perguntas" aria-labelledby="perguntas-title" className="section-pad relative border-t border-border">
      <div className="wrap grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div>
          <h2 id="perguntas-title" className="section-title">
            Perguntas frequentes.
          </h2>
          <p className="section-lead">
            Sobre outra coisa? A{" "}
            <Link href="/docs" className="text-fg underline decoration-border-strong underline-offset-4 hover-fine:decoration-ember">
              documentação
            </Link>{" "}
            tem os comandos e limites da API.
          </p>
        </div>
        <div className="border-t border-border">
          {QUESTIONS.map((item) => (
            <details key={item.question} className="faq-item group border-b border-border">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-6 py-4 text-left text-[16px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:text-accent-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                {item.question}
                <svg aria-hidden="true" viewBox="0 0 16 16" className="faq-plus size-4 shrink-0 text-accent-fg">
                  <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </summary>
              <p className="max-w-2xl pb-5 text-[15px] leading-relaxed text-fg-2">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
