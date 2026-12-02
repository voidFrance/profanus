import { latestKev } from "@/lib/kev";
import { cn } from "@/lib/utils";

const CATALOG_URL =
  "https://www.cisa.gov/known-exploited-vulnerabilities-catalog";

/** "2026-11-30" → "30.11": o ano está no cabeçalho do feed. */
const dayMonth = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

const linkCls =
  "underline decoration-void-700 underline-offset-4 transition-[color,text-decoration-color] duration-140 ease-smooth hover:text-alabaster-100 hover:decoration-ember focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-ember";

/**
 * Célula do bento com os últimos CVEs de exploração confirmada (CISA KEV) e as
 * CWEs de cada um. Ocupa as duas colunas que sobram ao lado de Créditos no lg
 * e a linha inteira no md. Sem resposta da CISA: diz isso e aponta o catálogo.
 */
export async function KevFeed({ className }: { className?: string }) {
  const kev = await latestKev(6);

  return (
    <section
      aria-labelledby="kev-title"
      className={cn(
        "flex min-h-64 flex-col gap-5 bg-void-950 p-5 sm:p-8",
        className,
      )}
    >
      <header className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-2">
        <h3
          id="kev-title"
          className="font-display text-h3 font-bold uppercase text-alabaster-100"
        >
          Exploração confirmada
        </h3>
        <p className="flex items-center gap-2 font-mono text-micro uppercase text-alabaster-400">
          <span aria-hidden="true" className="size-1.5 bg-ember" />
          {kev?.version ? `CISA KEV · versão ${kev.version}` : "CISA KEV"}
        </p>
      </header>
      <p className="max-w-[60ch] text-pretty text-body text-alabaster-300">
        Os CVEs que entraram por último no catálogo de vulnerabilidades
        exploradas em ataques reais, com a fraqueza (CWE) que os causou.
        Atualizado a cada hora.
      </p>

      {kev && kev.latest.length > 0 ? (
        <ol className="flex flex-col border-t border-void-700">
          {kev.latest.map((e) => (
            <li
              key={e.cve}
              className="grid grid-cols-[3.5rem_1fr] gap-x-4 gap-y-1 border-b border-void-700 py-3 font-mono text-micro sm:grid-cols-[3.5rem_11rem_1fr_auto] sm:items-baseline"
            >
              <time
                dateTime={e.added}
                className="tabular-nums text-alabaster-400"
              >
                {dayMonth(e.added)}
              </time>
              <a
                href={`https://nvd.nist.gov/vuln/detail/${e.cve}`}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "font-medium tabular-nums text-alabaster-100",
                  linkCls,
                )}
              >
                {e.cve}
              </a>
              <span
                className="col-start-2 truncate text-alabaster-300 sm:col-start-auto"
                title={`${e.vendor} ${e.product}`}
              >
                {e.vendor} · {e.product}
              </span>
              <span className="col-start-2 flex flex-wrap gap-x-3 gap-y-1 sm:col-start-auto sm:justify-end">
                {e.ransomware ? (
                  <span className="uppercase text-sev-critical">
                    ransomware
                  </span>
                ) : null}
                {e.cwes.length > 0 ? (
                  e.cwes.map((cwe) => (
                    <a
                      key={cwe}
                      href={`https://cwe.mitre.org/data/definitions/${cwe.slice(4)}.html`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn("text-ember-text", linkCls)}
                    >
                      {cwe}
                    </a>
                  ))
                ) : (
                  <span className="text-alabaster-400">CWE não atribuída</span>
                )}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="border-t border-void-700 pt-3 font-mono text-micro uppercase text-alabaster-400">
          O catálogo da CISA não respondeu agora. Nova tentativa na próxima
          visita.
        </p>
      )}

      <p className="mt-auto font-mono text-micro uppercase text-alabaster-400">
        {kev ? `${kev.total.toLocaleString("pt-BR")} CVEs no catálogo · ` : ""}
        <a
          href={CATALOG_URL}
          target="_blank"
          rel="noopener noreferrer"
          className={linkCls}
        >
          Fonte: CISA ↗
        </a>
      </p>
    </section>
  );
}
