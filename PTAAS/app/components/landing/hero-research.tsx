import type { CSSProperties, ReactNode } from "react";
import "./hero-research.css";

/**
 * Janela de pesquisa do herói: a varredura de checkout.loja.com.br em quatro
 * passos (posse, superfície, achados, prova). Zero JS; o movimento vive em
 * hero-research.css e roda no carregamento. Os estados de cada passo são
 * anunciados por texto real; o spinner é decorativo.
 */

const POSSE = ["DNS TXT", "arquivo .well-known", "e-mail do domínio"];

const SUPERFICIE = [
  { label: "subdomínios", width: "82%" },
  { label: "portas", width: "56%" },
  { label: "rotas", width: "34%" },
];

const ACHADOS = [
  { severity: "Alta", tone: "alta", title: "IDOR em /api/pedidos" },
  { severity: "Média", tone: "media", title: "CORS permissivo" },
  { severity: "Baixa", tone: "baixa", title: "Header ausente" },
] as const;

function Glyph({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {children}
    </svg>
  );
}

function StepHead({
  icon,
  title,
  running,
  done,
}: {
  icon: ReactNode;
  title: string;
  running: string;
  done: string;
}) {
  return (
    <div className="hr-step-head">
      <span className="hr-icon">{icon}</span>
      <strong className="hr-step-title">{title}</strong>
      <span className="hr-status">
        <span className="is-running">
          <i aria-hidden="true" className="hr-spin" />
          {running}
        </span>
        <span className="is-done">
          <Glyph className="hr-check">
            <path d="M5 12.5 9.5 17 19 7.5" />
          </Glyph>
          {done}
        </span>
      </span>
    </div>
  );
}

export function HeroResearch() {
  return (
    <div className="hr-window">
      <div className="hr-window-bar">
        <span aria-hidden="true" className="hr-dots">
          <i />
          <i />
          <i />
        </span>
        <span className="hr-address">profanus.app/varredura</span>
        <span className="hr-live">
          <i aria-hidden="true" />
          Dados reais
        </span>
      </div>

      <div className="hr-top">
        <p className="hr-query">
          <span aria-hidden="true" className="hr-prompt">
            $
          </span>
          <span className="hr-typed">checkout.loja.com.br</span>
        </p>

        <div className="hr-progress">
          <p className="hr-progress-label">
            <span className="is-running">Varrendo superfície…</span>
            <span className="is-done">4 de 4 verificações prontas</span>
          </p>
          <div aria-hidden="true" className="hr-progress-track">
            <span className="hr-progress-fill" />
          </div>
        </div>
      </div>

      <ol className="hr-steps">
        <li className="hr-step" style={{ "--i": 0 } as CSSProperties}>
          <StepHead
            icon={
              <Glyph>
                <rect x="5" y="11" width="14" height="9" />
                <path d="M8 11V8a4 4 0 0 1 8 0v3" />
              </Glyph>
            }
            title="Posse"
            running="Verificando"
            done="3 de 3"
          />
          <ul className="hr-rows">
            {POSSE.map((label, n) => (
              <li key={label} className="hr-row" style={{ "--n": n } as CSSProperties}>
                <span className="hr-row-label">{label}</span>
                <Glyph className="hr-check">
                  <path d="M5 12.5 9.5 17 19 7.5" />
                </Glyph>
              </li>
            ))}
          </ul>
        </li>

        <li className="hr-step" style={{ "--i": 1 } as CSSProperties}>
          <StepHead
            icon={
              <Glyph>
                <circle cx="12" cy="12" r="8" />
                <circle cx="12" cy="12" r="3" />
                <path d="M12 12l5.5-5.5" />
              </Glyph>
            }
            title="Superfície"
            running="Mapeando"
            done="mapeada"
          />
          <ul className="hr-rows">
            {SUPERFICIE.map((row, n) => (
              <li key={row.label} className="hr-row hr-row-meter" style={{ "--n": n } as CSSProperties}>
                <span className="hr-row-label">{row.label}</span>
                <span aria-hidden="true" className="hr-meter">
                  <span className="hr-bar" style={{ "--w": row.width } as CSSProperties} />
                </span>
              </li>
            ))}
          </ul>
        </li>

        <li className="hr-step" style={{ "--i": 2 } as CSSProperties}>
          <StepHead
            icon={
              <Glyph>
                <path d="M12 4 21 19H3Z" />
                <path d="M12 10v4" />
                <path d="M12 16.5v.01" />
              </Glyph>
            }
            title="Achados"
            running="Analisando"
            done="3 achados"
          />
          <ul className="hr-cards">
            {ACHADOS.map((card, n) => (
              <li key={card.title} className="hr-card" style={{ "--n": n } as CSSProperties}>
                <span className={`hr-sev hr-sev-${card.tone}`}>{card.severity}</span>
                <span className="hr-card-title">{card.title}</span>
              </li>
            ))}
          </ul>
        </li>

        <li className="hr-step hr-step-proof" style={{ "--i": 3 } as CSSProperties}>
          <StepHead
            icon={
              <Glyph>
                <path d="M6 3h8l4 4v14H6Z" />
                <path d="M9 12h6M9 16h4" />
              </Glyph>
            }
            title="Prova"
            running="Selando"
            done="selada"
          />
          <div className="hr-proof">
            <p className="hr-proof-head">Relatório de posse e superfície</p>
            <dl className="hr-proof-rows">
              <div>
                <dt>alvo</dt>
                <dd>checkout.loja.com.br</dd>
              </div>
              <div>
                <dt>posse</dt>
                <dd>3 de 3 provas</dd>
              </div>
              <div>
                <dt>achados</dt>
                <dd>3, sendo 1 alta</dd>
              </div>
              <div>
                <dt>hash</dt>
                <dd>9c41e7…b0f3</dd>
              </div>
            </dl>
          </div>
          <span className="hr-chip">sha-256 selado</span>
        </li>
      </ol>

      <p className="sr-only">
        Varredura de checkout.loja.com.br concluída: posse comprovada em três
        provas, superfície mapeada, três achados (um de severidade alta) e
        relatório selado com sha-256.
      </p>
    </div>
  );
}
