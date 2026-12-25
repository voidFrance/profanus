"use client";

import { useRef, useState } from "react";
import "./proof-inspector.css";

interface Stage {
  id: string;
  index: string;
  label: string;
  title: string;
  status: string;
  statusTone: "ok" | "ember" | "neutral";
  summary: string;
  lines: ReadonlyArray<{
    k: string;
    v: string;
    hot?: boolean;
  }>;
  footer: string;
}

const STAGES: ReadonlyArray<Stage> = [
  {
    id: "posse",
    index: "01",
    label: "Posse",
    title: "Domínio confirmado antes do primeiro pacote",
    status: "VERIFICADO",
    statusTone: "ok",
    summary: "Nenhum teste é disparado até o controle do domínio ser comprovado via registro DNS.",
    lines: [
      { k: "ALVO", v: "api.exemplo.com.br" },
      { k: "MÉTODO", v: "DNS TXT · _profanus-verify" },
      { k: "RESULTADO", v: "token correspondente encontrado", hot: true },
      { k: "ESCOPO", v: "api.exemplo.com.br (sem subdomínios externos)" },
    ],
    footer: "Autorização registrada · exemplo demonstrativo",
  },
  {
    id: "evidencia",
    index: "02",
    label: "Evidência",
    title: "Requisição e resposta reproduzíveis",
    status: "ALTA · IDOR",
    statusTone: "ember",
    summary: "A falha vem acompanhada do pedido enviado e da resposta recebida, com dados pessoais ocultados.",
    lines: [
      { k: "PEDIDO", v: "GET /v1/faturas/fat_94a21c" },
      { k: "SESSÃO", v: "Bearer [equipe-sul · redigido]" },
      { k: "RESPOSTA", v: "200 OK · equipe_id: norte", hot: true },
      { k: "IMPACTO", v: "leitura de fatura fora da equipe responsável" },
    ],
    footer: "Dados sensíveis redigidos automaticamente",
  },
  {
    id: "hash",
    index: "03",
    label: "SHA-256",
    title: "Integridade selada por hash criptográfico",
    status: "SELADO",
    statusTone: "ok",
    summary: "Cada artefato recebe uma assinatura SHA-256 para provar que a evidência não foi alterada.",
    lines: [
      { k: "ARTEFATO", v: "evidencia-F-1042.md" },
      { k: "ALGORITMO", v: "SHA-256" },
      { k: "DIGEST", v: "6f02a8c9…e71d036b", hot: true },
      { k: "STATUS", v: "conferência íntegra no reteste" },
    ],
    footer: "Hash determinístico do conteúdo redigido",
  },
  {
    id: "relatorio",
    index: "04",
    label: "Relatório",
    title: "Prioridade clara para a equipe corrigir",
    status: "MARKDOWN",
    statusTone: "neutral",
    summary: "Entrega direta em Markdown com gravidade, causa raiz, evidência e passos de validação pós-correção.",
    lines: [
      { k: "ORDEM", v: "1º Crítico · 2º Alto · 3º Médio" },
      { k: "SEÇÃO", v: "Impacto · Evidência · Correção" },
      { k: "AÇÃO", v: "escopo por equipe_id na consulta", hot: true },
      { k: "RETESTE", v: "validar retorno 403/404 para outra equipe" },
    ],
    footer: "Pronto para abrir issue e acompanhar correção",
  },
];

export function ProofInspector() {
  const [activeId, setActiveId] = useState<string>(STAGES[1]!.id);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const current = STAGES.find((stage) => stage.id === activeId) ?? STAGES[0]!;

  const handleTabKeyDown = (index: number, event: React.KeyboardEvent<HTMLButtonElement>) => {
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % STAGES.length;
    else if (event.key === "ArrowLeft") nextIndex = (index - 1 + STAGES.length) % STAGES.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = STAGES.length - 1;
    if (nextIndex === -1) return;

    event.preventDefault();
    const nextStage = STAGES[nextIndex]!;
    setActiveId(nextStage.id);
    tabRefs.current[nextIndex]?.focus();
  };

  return (
    <aside className="pf-inspector" aria-label="Exemplo interativo do fluxo de prova">
      <div className="pf-inspector-frame">
        <div className="pf-inspector-head">
          <div className="pf-inspector-title">
            <span className="pf-inspector-dot" aria-hidden="true" />
            <span>cadeia-de-prova</span>
          </div>
          <span className="pf-inspector-badge" data-tone={current.statusTone}>
            {current.status}
          </span>
        </div>

        <div className="pf-inspector-tabs" role="tablist" aria-label="Etapas da evidência">
          {STAGES.map((stage, index) => {
            const selected = stage.id === current.id;
            return (
              <button
                key={stage.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`pf-tab-${stage.id}`}
                aria-selected={selected}
                aria-controls={`pf-panel-${stage.id}`}
                tabIndex={selected ? 0 : -1}
                className="pf-inspector-tab"
                data-active={selected}
                onClick={() => setActiveId(stage.id)}
                onKeyDown={(event) => handleTabKeyDown(index, event)}
              >
                <span className="pf-inspector-tab-idx">{stage.index}</span>
                <span className="pf-inspector-tab-lbl">{stage.label}</span>
              </button>
            );
          })}
        </div>

        <div
          key={current.id}
          id={`pf-panel-${current.id}`}
          role="tabpanel"
          aria-labelledby={`pf-tab-${current.id}`}
          className="pf-inspector-body"
        >
          <div className="pf-inspector-heading">
            <p className="pf-inspector-step">Etapa {current.index} de 04</p>
            <h2>{current.title}</h2>
            <p className="pf-inspector-summary">{current.summary}</p>
          </div>

          <dl className="pf-inspector-rows">
            {current.lines.map((line) => (
              <div key={line.k} className="pf-inspector-row" data-hot={line.hot || undefined}>
                <dt>{line.k}</dt>
                <dd>{line.v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="pf-inspector-foot">
          <span>{current.footer}</span>
          <span className="pf-inspector-foot-idx">{current.index}/04</span>
        </div>
      </div>

      <div className="pf-inspector-meta" aria-hidden="true">
        <span>fluxo real do relatório</span>
        <span>dados fictícios nesta prévia</span>
      </div>
    </aside>
  );
}
