/**
 * Cobertura — verificada contra o motor (`engine/profanus`) e o worker:
 *  - testado em toda varredura: o worker roda todas as fases (E0–E5);
 *  - depende de contas: `e3b_access` e `e3d_race` precisam de `--accounts`,
 *    que o worker ainda não passa (o console não tem onde as cadastrar);
 *  - fora do âmbito: o que /docs e a página sempre excluíram.
 */

const GROUPS = [
  {
    id: "sempre",
    title: "Testado em toda varredura",
    note: null,
    items: [
      "Reconhecimento da superfície HTTP: rotas, parâmetros, robots, sitemap e OpenAPI.",
      "Dependências expostas e CVE conhecidas por versão.",
      "Injeção com prova: SQL, comandos, templates (SSTI), XSS refletido, LFI, CRLF e SSRF.",
      "Cabeçalhos, redirecionamentos e configuração de borda.",
      "Confirmação: cada achado é reexecutado antes de ser publicado.",
    ],
  },
  {
    id: "contas",
    title: "Depende de contas de teste",
    note: "O motor suporta estes testes, mas precisam de contas do alvo. O console ainda não tem onde cadastrá-las; sem elas, a cobertura marca-os como não testados.",
    items: [
      "Autorização entre contas e organizações (um usuário lendo dados de outro).",
      "Áreas administrativas e redefinição de senha.",
      "Condições de corrida em operações sensíveis.",
    ],
  },
  {
    id: "fora",
    title: "Fora do âmbito",
    note: null,
    items: [
      "Engenharia social, phishing e acesso físico.",
      "Exploração destrutiva, negação de serviço e força bruta sustentada.",
      "Binários, aplicativos móveis e firmware.",
      "Redes internas, IPs privados e qualquer alvo sem posse comprovada.",
    ],
  },
] as const;

function Mark({ kind }: { kind: (typeof GROUPS)[number]["id"] }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (kind === "sempre") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-[3px] size-4 shrink-0 text-success">
        <path d="M3 8.5l3 3l7 -7" {...common} />
      </svg>
    );
  }
  if (kind === "contas") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-[3px] size-4 shrink-0 text-warning">
        <circle cx="8" cy="8" r="5.5" {...common} />
        <path d="M8 5v3.2l2 1.3" {...common} />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="mt-[3px] size-4 shrink-0 text-fg-3">
      <path d="M4 4l8 8M12 4l-8 8" {...common} />
    </svg>
  );
}

export function Coverage() {
  return (
    <section id="cobertura" aria-labelledby="cobertura-title" className="section-pad relative border-t border-border">
      <div className="wrap">
        <div className="max-w-2xl">
          <h2 id="cobertura-title" className="section-title">
            O que é testado, o que depende de contas e o que fica de fora.
          </h2>
          <p className="section-lead">
            A cobertura é parte do relatório. Fora do âmbito não significa limpo: significa não testado.
          </p>
        </div>

        <div className="mt-12 grid gap-px overflow-hidden rounded-xl border border-border bg-border lg:grid-cols-3">
          {GROUPS.map((group) => (
            <section key={group.id} aria-labelledby={`cob-${group.id}`} className="flex flex-col bg-surface p-6 sm:p-7">
              <h3 id={`cob-${group.id}`} className="text-[17px] font-semibold text-fg">
                {group.title}
              </h3>
              <ul className="mt-5 flex flex-col gap-3.5">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-3 text-[14.5px] leading-relaxed text-fg-2">
                    <Mark kind={group.id} />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              {group.note ? (
                <p className="mt-6 rounded-lg border border-warning/30 bg-warning/[0.06] px-4 py-3 text-[13.5px] leading-relaxed text-fg-2">
                  {group.note}
                </p>
              ) : null}
            </section>
          ))}
        </div>
      </div>
    </section>
  );
}
