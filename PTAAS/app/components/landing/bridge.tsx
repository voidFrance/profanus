/**
 * Costura entre capítulos (cara-propria, 05-composicao): a última linha de uma
 * seção é a pergunta que a próxima responde, com o caminho até ela.
 */
export function Bridge({ question, href }: { question: string; href: string }) {
  return (
    <a
      href={href}
      className="group mt-16 inline-flex min-h-11 items-center gap-3 font-mono text-[13px] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100"
    >
      <span aria-hidden="true" className="h-px w-10 bg-ember transition-[width] duration-(--motion-dur-3) ease-out group-hover:w-16" />
      {question}
      <span aria-hidden="true" className="text-ember-hot">↓</span>
    </a>
  );
}
