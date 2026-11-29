/**
 * Como funciona: os quatro passos reais, por ordem, com o detalhe técnico que
 * os torna verificáveis (valores de /docs e das rotas da API). É uma
 * sequência de verdade, por isso leva numeração.
 */

const STEPS = [
  {
    n: "I",
    title: "Cadastre o alvo",
    body: "Um domínio ou IP público. O valor é normalizado: minúsculas, sem esquema, caminho ou curinga.",
    tech: "api.exemplo.com.br",
    techLabel: "Exemplo de alvo",
  },
  {
    n: "II",
    title: "Prove a posse",
    body: "Publique o token num registro TXT. Sem acesso ao DNS, sirva-o em /.well-known/profanus-verify.txt.",
    tech: '_profanus.api.exemplo.com.br  TXT  "profanus-verify=<token>"',
    techLabel: "Registro DNS",
  },
  {
    n: "III",
    title: "Peça a varredura",
    body: "As fases rodam em ordem, somente leitura e com taxa limitada. Só se publica o que foi reproduzido.",
    tech: "na fila → em curso → concluída",
    techLabel: "Estados",
  },
  {
    n: "IV",
    title: "Receba a prova",
    body: "Um relatório .md por varredura: pedido, resposta, impacto, correção e hash. A cobertura diz o que não foi testado.",
    tech: "GET /api/runs/<id>/report",
    techLabel: "Relatório",
  },
] as const;

export function Method() {
  return (
    <section id="como-funciona" aria-labelledby="como-title" className="section-pad relative">
      <div className="wrap">
        <div className="max-w-2xl">
          <h2 id="como-title" className="section-title">
            Do domínio à prova, em quatro passos.
          </h2>
          <p className="section-lead">
            Nada é testado antes de a posse estar provada. Depois disso, cada passo deixa rasto
            que você pode conferir.
          </p>
        </div>

        <ol className="method-list mt-12 grid gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((step) => (
            <li key={step.n} className="method-step flex flex-col bg-surface p-6 sm:p-7">
              <span aria-hidden="true" className="method-numeral font-mono text-[13px] text-accent-fg">
                {step.n}
              </span>
              <h3 className="mt-6 text-[18px] font-semibold tracking-[-0.01em] text-fg">{step.title}</h3>
              <p className="mt-2 text-[14.5px] leading-relaxed text-fg-2">{step.body}</p>
              <div className="mt-auto pt-6">
                <p className="text-[12px] text-fg-3">{step.techLabel}</p>
                <code className="mt-1.5 block whitespace-pre-wrap break-all rounded-md border border-border bg-bg px-3 py-2 font-mono text-[12px] leading-relaxed text-fg">
                  {step.tech}
                </code>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
