"use client";

import { useState } from "react";
import { Bridge } from "@/components/landing/bridge";

const OTHERS = {
  scanner: {
    label: "Scanner automático",
    name: "Scanner",
    time: "3 min",
    verdict: "Sem prova",
    lines: [
      "[MÉDIO] Possível IDOR em /v1/tenants/{id}/ledger",
      "confiança: tentativa",
      "evidência: não capturada",
      "",
      "Recomendação genérica:",
      "Valide a autorização em todos os endpoints.",
    ],
  },
  anual: {
    label: "Pentest anual",
    name: "Pentest anual",
    time: "3 semanas",
    verdict: "Desatualizado",
    lines: [
      "relatorio-final-v3.pdf · 84 páginas",
      "entregue 21 dias depois do teste",
      "",
      "Desde então:",
      "  14 deploys em produção",
      "  6 rotas novas sem teste",
    ],
  },
} as const;

type OtherKey = keyof typeof OTHERS;

const PROFANUS_LINES = [
  "GET /v1/tenants/ten_99281a/ledger → 200",
  "resposta com saldo de outra organização",
  "",
  "Achado F-1042 · crítico · reproduzível",
  "Correção: org_id derivado da sessão + RLS",
  "Prova: sha256 de pedido e resposta",
];

function Terminal({
  name,
  time,
  verdict,
  good,
  lines,
}: {
  name: string;
  time: string;
  verdict: string;
  good: boolean;
  lines: readonly string[];
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-void-700 bg-void-900">
      <div className="flex items-center justify-between gap-3 border-b border-void-700 px-5 py-3.5">
        <span className="flex items-center gap-2.5 text-[15px] font-medium text-alabaster-100">
          <span
            aria-hidden="true"
            className={`grid size-5 place-items-center text-[11px] font-semibold ${good ? "bg-ember text-on-ember" : "bg-void-700 text-alabaster-300"}`}
          >
            {name.charAt(0)}
          </span>
          {name}
        </span>
        <span className="flex items-center gap-3 font-mono text-[12px]">
          <span className="text-alabaster-400">{time}</span>
          <span className={good ? "text-ok" : "text-ember-hot"}>{verdict}</span>
        </span>
      </div>
      <pre className="min-h-[220px] overflow-x-auto p-5 font-mono text-[13px] leading-[1.8] text-alabaster-300">
        <code>
          <span className="text-ember-hot">operador@profanus</span>:~$ profanus scan loja.com.br{"\n\n"}
          {lines.join("\n")}
        </code>
      </pre>
    </div>
  );
}

/** Lado a lado: o mesmo alvo, o que cada abordagem entrega. */
export function Comparison() {
  const [other, setOther] = useState<OtherKey>("scanner");
  const current = OTHERS[other];

  return (
    <section aria-labelledby="comparar-title" id="comparar" className="scroll-mt-24 px-5 pb-28 pt-12 sm:px-6">
      <div className="mx-auto max-w-[1180px]">
        <h2
          id="comparar-title"
          className="font-display text-[clamp(2.4rem,5.4vw,4.5rem)] font-semibold leading-[1] tracking-[-0.05em] text-alabaster-100"
        >
          Eles avisam.
          <br />
          O <span className="text-ember">Profanus</span> prova.
        </h2>
        <p className="mt-5 max-w-[60ch] text-[17px] leading-relaxed text-alabaster-300">
          O mesmo alvo, a mesma falha de acesso entre organizações. Do lado
          esquerdo, o que você recebe do Profanus. Do direito, o que costuma chegar.
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
          <span className="text-[14px] text-alabaster-400">Comparar com</span>
          <div role="radiogroup" aria-label="Comparar com" className="flex rounded-full bg-void-900 p-1">
            {(Object.keys(OTHERS) as OtherKey[]).map((key) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={other === key}
                onClick={() => setOther(key)}
                className={`min-h-11 rounded-full px-4 text-[14px] transition-colors duration-(--motion-dur-2) ease-out ${
                  other === key ? "bg-alabaster-100 text-void-950" : "text-alabaster-300 hover-fine:text-alabaster-100"
                }`}
              >
                {OTHERS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Terminal name="Profanus" time="12 s" verdict="Comprovado" good lines={PROFANUS_LINES} />
          <Terminal key={other} name={current.name} time={current.time} verdict={current.verdict} good={false} lines={current.lines} />
        </div>
        <Bridge question="O que exatamente a varredura testa?" href="#cobertura" />
      </div>
    </section>
  );
}
