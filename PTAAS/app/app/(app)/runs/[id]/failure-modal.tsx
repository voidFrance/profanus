"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatUtc } from "@/lib/queries/format";
import { readablePhase } from "@/app/(app)/runs/_components/run-model";

export interface FailureModalProps {
  runId: string;
  assetLabel: string;
  codes: string[];
  missingStages: string[];
  engineExitCode: number | null;
  occurredAt: string | null;
  skippedUnits: number;
  totalSeconds: number | null;
  credit: {
    amount: number;
    state: "reserved" | "settled" | "refunded";
    settledAt: string | null;
  } | null;
}

const FAILURE_COPY: Record<string, { title: string; detail: string }> = {
  incomplete: {
    title: "Execução incompleta (prazo esgotado)",
    detail:
      "O tempo máximo da varredura acabou antes que todas as etapas fossem concluídas. As fases finais foram puladas e o resultado não é considerado completo.",
  },
  phase_error: {
    title: "Falha em uma ou mais etapas",
    detail:
      "Pelo menos uma etapa não encerrou com status ok durante a execução do motor.",
  },
  reported_errors: {
    title: "Erros reportados pelo motor",
    detail:
      "O motor registrou erros internos ou falhas de callback ao processar esta varredura.",
  },
  engine_exit: {
    title: "Encerramento inesperado do motor",
    detail:
      "O processo do motor terminou com código de saída diferente de zero.",
  },
  scope_mismatch: {
    title: "Divergência de escopo autorizado",
    detail:
      "O hash do escopo executado pelo motor não corresponde ao escopo autorizado registrado no console.",
  },
  invalid_final_stage: {
    title: "Etapa final inválida",
    detail:
      "O fechamento da varredura não veio da etapa final esperada (Relatório ou worker).",
  },
};

export function describeFailureReason(code: string): { title: string; detail: string } {
  return (
    FAILURE_COPY[code] ?? {
      title: `Falha técnica (${code})`,
      detail: "A varredura não concluiu normalmente e foi marcada como erro pelo servidor.",
    }
  );
}

export function FailureModalButton(props: FailureModalProps) {
  const [open, setOpen] = useState(false);
  const reasons =
    props.codes.length > 0
      ? props.codes.map((code) => ({ code, ...describeFailureReason(code) }))
      : [
          {
            code: "unknown",
            title: "Execução interrompida",
            detail:
              "A varredura encerrou em estado de erro antes de concluir todas as verificações.",
          },
        ];

  return (
    <>
      <Button variant="outline" size="md" onClick={() => setOpen(true)}>
        Ver motivo da falha
      </Button>

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={`DIAGNÓSTICO DA FALHA · ${props.assetLabel}`}
        panelClassName="max-w-2xl"
      >
        <div className="space-y-5">
          {/* Status do crédito */}
          {props.credit?.state === "refunded" ? (
            <div className="border border-void-700 border-t-2 border-t-state-verified bg-void-950 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-micro font-semibold uppercase text-state-verified">
                  CRÉDITO DEVOLVIDO AUTOMATICAMENTE
                </span>
                <Badge severity="ok">+{props.credit.amount} créd.</Badge>
              </div>
              <p className="mt-2 text-body text-alabaster-300">
                Os <strong className="text-alabaster-100">{props.credit.amount} créditos</strong>{" "}
                reservados para esta varredura voltaram para a carteira da sua organização.
              </p>
              {props.credit.settledAt ? (
                <p className="mt-1 font-mono text-micro text-text-meta">
                  Estornado em {formatUtc(props.credit.settledAt)}
                </p>
              ) : null}
            </div>
          ) : props.credit?.state === "reserved" ? (
            <div className="border border-void-700 border-t-2 border-t-state-running bg-void-950 p-4">
              <p className="font-mono text-micro font-semibold uppercase text-state-running">
                ESTORNO PENDENTE ({props.credit.amount} CRÉDITOS)
              </p>
              <p className="mt-1 text-body text-alabaster-300">
                A reserva ainda não foi encerrada. Se o estorno não aparecer após atualizar a página,
                entre em contato informando o ID do run.
              </p>
            </div>
          ) : null}

          {/* Motivos registrados */}
          <div className="space-y-2.5">
            <p className="hud-micro text-alabaster-400">MOTIVO DA FALHA</p>
            {reasons.map((r) => (
              <div
                key={r.code}
                className="border border-void-700 border-l-2 border-l-sev-critical bg-void-950 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-body font-semibold text-alabaster-100">{r.title}</p>
                  <span className="font-mono text-micro uppercase text-text-meta">
                    {r.code}
                  </span>
                </div>
                <p className="mt-1 text-body text-alabaster-300">{r.detail}</p>
              </div>
            ))}
          </div>

          {/* Fases puladas */}
          {props.missingStages.length > 0 ? (
            <div className="space-y-2">
              <p className="hud-micro text-alabaster-400">
                ETAPAS NÃO CONCLUÍDAS ({props.missingStages.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {props.missingStages.map((stage) => {
                  const id = readablePhase(stage, null);
                  return (
                    <Badge key={stage} severity="crit">
                      {id.label} ({stage.toUpperCase()})
                    </Badge>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Metadados técnicos */}
          <div className="grid grid-cols-2 gap-px border border-void-700 bg-void-700 font-mono text-micro tabular-nums sm:grid-cols-3">
            <div className="bg-void-950 p-3">
              <p className="text-text-meta">RUN ID</p>
              <p className="mt-1 text-alabaster-100">{props.runId.slice(0, 8)}</p>
            </div>
            <div className="bg-void-950 p-3">
              <p className="text-text-meta">TEMPO EXECUTADO</p>
              <p className="mt-1 text-alabaster-100">
                {props.totalSeconds !== null ? `${props.totalSeconds.toFixed(1)} s` : "—"}
              </p>
            </div>
            <div className="col-span-2 bg-void-950 p-3 sm:col-span-1">
              <p className="text-text-meta">CÓDIGO DE SAÍDA</p>
              <p className="mt-1 text-alabaster-100">
                {props.engineExitCode !== null ? props.engineExitCode : "—"}
              </p>
            </div>
          </div>

          {props.skippedUnits > 0 ? (
            <p className="font-mono text-micro text-alabaster-400">
              {props.skippedUnits} unidades de teste foram ignoradas/cortadas pelo limite de tempo.
            </p>
          ) : null}

          {props.occurredAt ? (
            <p className="font-mono text-micro text-text-meta">
              Encerrado em {formatUtc(props.occurredAt)}
            </p>
          ) : null}
        </div>
      </Dialog>
    </>
  );
}
