import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import "./report-sample.css";

export function ReportSample() {
  return (
    <section
      id="relatorio"
      className="pf-report landing-section"
      aria-labelledby="report-title"
      tabIndex={-1}
    >
      <div className="pf-report-grid">
        <div className="pf-report-copy">
          <p className="pf-eyebrow">Amostra de achado</p>
          <h2 id="report-title" className="font-display">
            O que precisa de atenção primeiro?
          </h2>
          <p>
            Veja como uma falha aparece no relatório. Abra cada seção para entender
            o risco, a evidência reproduzível e o que sua equipe deve corrigir.
          </p>
          <Link href="/registro" className="pf-report-cta">
            Criar conta
            <Icon name="arrow-right" className="size-4" strokeWidth={2} />
          </Link>
        </div>

        <article className="pf-sheet scope-paper" aria-labelledby="sample-title">
          <header>
            <div className="pf-sheet-brand">
              <strong>Profanus</strong>
              <span className="pf-sheet-id">F-1042</span>
            </div>
            <span className="pf-sheet-demo">Exemplo fictício</span>
          </header>

          <div className="pf-sheet-sev">
            <span className="pf-sheet-sev-dot" aria-hidden="true" />
            <span>Prioridade alta · Controle de acesso</span>
          </div>

          <h3 id="sample-title">Faturas visíveis fora da equipe responsável</h3>

          <details open>
            <summary>Impacto</summary>
            <p>
              Dados de cobrança de clientes podem ficar expostos a pessoas que não
              trabalham com essas contas.
            </p>
          </details>
          <details>
            <summary>Evidência</summary>
            <p>
              Na demonstração, uma fatura da equipe Norte apareceu na lista da equipe
              Sul. Os dados pessoais foram ocultados antes do registro.
            </p>
          </details>
          <details>
            <summary>Correção recomendada</summary>
            <p>
              Limite a visualização de cada fatura à equipe responsável no servidor.
              Depois, confirme que as demais equipes passaram a receber 403/404.
            </p>
          </details>

          <footer className="pf-sheet-foot">
            <span>sha256: 6f02a8c9…e71d036b</span>
            <span>Markdown</span>
          </footer>
        </article>
      </div>
    </section>
  );
}
