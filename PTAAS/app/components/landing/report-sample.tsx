import Link from "next/link";
import "./report-sample.css";

export function ReportSample() {
  return (
    <section id="relatorio" className="pf-report landing-section" aria-labelledby="report-title" tabIndex={-1}>
      <div className="pf-report-grid">
        <div>
          <h2 id="report-title" className="font-display">O que precisa de atenção primeiro?</h2>
          <p>Veja como uma falha aparece no relatório. Abra cada seção para entender o risco e o que sua equipe pode fazer.</p>
          <Link href="/registro">Criar conta</Link>
        </div>
        <article className="pf-sheet scope-paper" aria-labelledby="sample-title">
          <header>
            <strong>Profanus</strong>
            <span>Exemplo fictício</span>
          </header>
          <p>Prioridade alta</p>
          <h3 id="sample-title">Faturas visíveis fora da equipe responsável</h3>
          <details open>
            <summary>Impacto</summary>
            <p>Dados de cobrança de clientes podem ficar expostos a pessoas que não trabalham com essas contas.</p>
          </details>
          <details>
            <summary>Evidência</summary>
            <p>Na demonstração, uma fatura da equipe Norte apareceu na lista da equipe Sul. Os dados pessoais foram ocultados.</p>
          </details>
          <details>
            <summary>Correção recomendada</summary>
            <p>Limite a visualização de cada fatura à equipe responsável. Depois, confirme que as demais equipes deixaram de vê-la.</p>
          </details>
        </article>
      </div>
    </section>
  );
}
