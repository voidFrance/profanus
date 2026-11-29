const TESTED = [
  "Rotas, parâmetros e superfície HTTP",
  "Autenticação, sessão e acesso entre organizações",
  "Injeção de SQL, comandos, templates e XML",
  "Lógica de negócio, idempotência e corridas",
  "Dependências expostas e configuração de borda",
] as const;

const EXCLUDED = [
  "Engenharia social, phishing e acesso físico",
  "Exploração destrutiva e negação de serviço",
  "Força bruta sustentada e teste de senhas vazadas",
  "Binários, aplicativos móveis e firmware",
  "Redes internas e alvos sem posse comprovada",
] as const;

/** Escopo como índice tipográfico: o que entra em corpo grande, o que fica de fora ao lado. */
export function Coverage() {
  return (
    <section
      id="cobertura"
      aria-labelledby="cobertura-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <h2
          id="cobertura-title"
          className="max-w-3xl font-display text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-alabaster-100"
        >
          O que testamos e o que fica de fora
        </h2>
        <p className="mt-4 max-w-[60ch] text-pretty text-base leading-relaxed text-alabaster-300">
          A varredura cobre o que dá para verificar sem escrever no seu sistema.
          Se um teste exigir efeito colateral, ele não roda.
        </p>

        <div className="mt-12 grid gap-12 lg:grid-cols-[2fr_1fr] lg:gap-16">
          <div>
            <h3 className="text-sm font-medium text-alabaster-400">Entra na varredura</h3>
            <ul className="mt-3 border-t border-void-700">
              {TESTED.map((item) => (
                <li
                  key={item}
                  className="border-b border-void-700 py-4 font-display text-[clamp(1.2rem,2.2vw,1.65rem)] font-medium leading-snug tracking-[-0.015em] text-alabaster-100"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-medium text-alabaster-400">Fica de fora</h3>
            <ul className="mt-3 border-t border-void-700">
              {EXCLUDED.map((item) => (
                <li
                  key={item}
                  className="border-b border-void-700 py-3 text-[15px] leading-relaxed text-alabaster-300 line-through decoration-void-600"
                >
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
