"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import {
  CREDIT_RUN_PROFILES,
  PLANS,
  planCreditCount,
  planCreditYield,
} from "@/app/precos/plans";

const PUBLIC_CREDITS = PLANS.flatMap((plan) =>
  plan.credits === null ? [] : [plan.credits],
);
const CREDIT_RANGE = `${Math.min(...PUBLIC_CREDITS).toLocaleString("pt-BR")}–${Math.max(
  ...PUBLIC_CREDITS,
).toLocaleString("pt-BR")}`;

export function CreditGuide({ className = "" }: { className?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={className}
      >
        Como funcionam os créditos
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Como funcionam os créditos"
        panelClassName="max-w-4xl"
      >
        <div>
          <div className="grid gap-5 border-b border-void-700 pb-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="max-w-[52ch]">
              <p className="font-mono text-micro font-bold uppercase tracking-wide text-ember-text">
                Plano × consumo
              </p>
              <p className="mt-2 text-balance font-text text-xl font-semibold leading-7 text-alabaster-100">
                O plano define a cobertura. Os créditos pagam as execuções.
              </p>
              <p className="mt-2 font-text text-sm leading-6 text-alabaster-300">
                Alvos, cadência e retenção ficam no plano. Cada varredura desconta
                do saldo quando começa.
              </p>
            </div>
            <div className="border-l-2 border-ember pl-4">
              <p className="font-mono text-micro uppercase text-alabaster-400">
                Planos públicos
              </p>
              <p className="mt-1 font-display text-h2 font-bold leading-none tabular-nums text-alabaster-100">
                {CREDIT_RANGE}
              </p>
              <p className="mt-1 font-mono text-micro text-alabaster-300">
                créditos por mês
              </p>
            </div>
          </div>

          <div className="grid gap-8 py-6 md:grid-cols-2">
            <section aria-labelledby="creditos-perfis">
              <div className="flex items-baseline justify-between gap-4 border-b border-void-600 pb-2">
                <h3
                  id="creditos-perfis"
                  className="font-mono text-micro font-bold uppercase text-alabaster-100"
                >
                  Escolha a profundidade
                </h3>
                <span className="font-mono text-micro uppercase text-alabaster-400">
                  por execução
                </span>
              </div>
              <dl>
                {CREDIT_RUN_PROFILES.map((profile, index) => (
                  <div
                    key={profile.code}
                    className="grid grid-cols-[2rem_minmax(0,1fr)_auto] gap-3 border-b border-void-700 py-4"
                  >
                    <span
                      aria-hidden="true"
                      className="pt-0.5 font-mono text-micro font-bold tabular-nums text-ember-text"
                    >
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div>
                      <dt className="font-mono text-body font-semibold text-alabaster-100">
                        {profile.label}
                      </dt>
                      <dd className="mt-1 font-text text-sm leading-5 text-alabaster-300">
                        {profile.description}
                      </dd>
                    </div>
                    <dd className="text-right">
                      <span className="font-display text-h3 font-bold leading-none tabular-nums text-alabaster-100">
                        {profile.credits}
                      </span>
                      <span className="mt-1 block font-mono text-micro uppercase text-alabaster-400">
                        créditos
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section aria-labelledby="creditos-planos">
              <div className="flex items-baseline justify-between gap-4 border-b border-void-600 pb-2">
                <h3
                  id="creditos-planos"
                  className="font-mono text-micro font-bold uppercase text-alabaster-100"
                >
                  O que cabe no plano
                </h3>
                <span className="font-mono text-micro uppercase text-alabaster-400">
                  por mês
                </span>
              </div>
              <div>
                {PLANS.map((plan) => {
                  const credits = planCreditCount(plan);
                  const yieldLabel = planCreditYield(plan);
                  return (
                    <div
                      key={plan.code}
                      className="grid grid-cols-[minmax(0,1fr)_auto] gap-4 border-b border-void-700 py-4"
                    >
                      <div>
                        <h4 className="font-mono text-body font-semibold uppercase text-alabaster-100">
                          {plan.name}
                        </h4>
                        <p className="mt-1 font-text text-sm leading-5 text-alabaster-300">
                          {yieldLabel
                            ? `${yieldLabel}.`
                            : "Créditos e volume definidos em contrato."}
                        </p>
                      </div>
                      <div className="text-right">
                        {credits ? (
                          <>
                            <p className="font-display text-h3 font-bold leading-none tabular-nums text-alabaster-100">
                              {credits}
                            </p>
                            <p className="mt-1 font-mono text-micro uppercase text-alabaster-400">
                              créditos/mês
                            </p>
                          </>
                        ) : (
                          <p className="font-mono text-body font-semibold uppercase text-alabaster-300">
                            Sob consulta
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-3 font-text text-sm leading-5 text-alabaster-400">
                As quantidades são alternativas: os mesmos créditos rendem uma
                delas, não a soma de todas.
              </p>
            </section>
          </div>

          <div className="flex flex-col gap-4 border-t border-void-700 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-[56ch] font-text text-sm leading-5 text-alabaster-400">
              A cobrança começa após a confirmação de posse do domínio.
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="pf-btn pf-btn-outline inline-flex min-h-11 shrink-0 items-center justify-center border border-line-ui bg-void-900 px-6 font-mono text-micro font-semibold uppercase text-alabaster-100"
            >
              Entendi
            </button>
          </div>
        </div>
      </Dialog>
    </>
  );
}