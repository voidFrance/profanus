import type { ReactNode } from "react";

type ChipTone = "crit" | "high" | "med";

const CHIP_CLASS: Record<ChipTone, string> = {
  crit: "border-crit/40 bg-crit/10 text-crit",
  high: "border-high/40 bg-high/10 text-high",
  med: "border-med/40 bg-med/10 text-med",
};

const TARGETS: ReadonlyArray<{
  host: string;
  state: string;
  tone: ChipTone;
  label: string;
}> = [
  {
    host: "api.pagamentos.corp.br",
    state: "verificado · há 4 min",
    tone: "crit",
    label: "crítica",
  },
  {
    host: "app.cliente.io",
    state: "verificado · há 3 h",
    tone: "high",
    label: "alta",
  },
  {
    host: "edge-gw.corp.br",
    state: "verificado · há 1 h",
    tone: "med",
    label: "média",
  },
];

function SeverityChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${CHIP_CLASS[tone]}`}
    >
      {children}
    </span>
  );
}

/**
 * Frame de consola em miniatura: janela de browser, três métricas acionáveis
 * e uma lista de alvos com chips de severidade. JSX puro — zero imagens.
 */
export function ConsoleFrame({ className = "" }: { className?: string }) {
  return (
    <div className={`relative ${className}`}>
      {/* Halo de calor atrás do metal — luz, não decoração. */}
      <div
        aria-hidden="true"
        className="console-halo pointer-events-none absolute -inset-10 z-0"
      />
      <div className="relative z-10 overflow-hidden rounded-xl border border-void-700 bg-void-900">
        {/* Barra do browser. */}
        <div className="flex h-9 items-center gap-2 border-b border-void-700 bg-void-850 px-3">
          <span aria-hidden="true" className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-void-600" />
            <span className="size-2 rounded-full bg-void-700" />
            <span className="size-2 rounded-full bg-void-800" />
          </span>
          <span className="mx-auto flex h-5 w-full max-w-[15rem] items-center justify-center gap-1.5 overflow-hidden rounded-sm border border-void-700 bg-void-900 px-2 font-mono text-[9px] text-alabaster-400">
            <span aria-hidden="true" className="size-1 rounded-full bg-ok" />
            <span className="truncate">app.profanus.io/alvos</span>
          </span>
          <span aria-hidden="true" className="w-10" />
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-medium text-alabaster-100">Alvos</p>
            <p className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-alabaster-400">
              <span aria-hidden="true" className="size-1 rounded-full bg-ok" />
              ao vivo
            </p>
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-void-700 bg-void-700">
            {[
              { label: "Alvos", value: "12", warm: false },
              { label: "Achados críticos", value: "1", warm: true },
              { label: "Varreduras a correr", value: "2", warm: false },
            ].map((metric) => (
              <div key={metric.label} className="min-w-0 bg-void-900 p-3">
                <dt className="font-mono text-[9px] uppercase leading-tight tracking-[0.12em] text-alabaster-400">
                  {metric.label}
                </dt>
                <dd
                  className={`mt-1.5 text-xl font-medium leading-none tabular-nums ${
                    metric.warm ? "text-ember-hot" : "text-alabaster-100"
                  }`}
                >
                  {metric.value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-4 overflow-hidden rounded-md border border-void-700">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-void-700 bg-void-850 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-alabaster-400">
              <span>Alvo</span>
              <span>Severidade</span>
            </div>
            <ul className="divide-y divide-void-700">
              {TARGETS.map((target) => (
                <li
                  key={target.host}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[10.5px] leading-tight text-alabaster-100">
                      {target.host}
                    </p>
                    <p className="mt-1 truncate font-mono text-[9px] text-alabaster-400">
                      {target.state}
                    </p>
                  </div>
                  <SeverityChip tone={target.tone}>{target.label}</SeverityChip>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-3 flex items-center justify-between gap-3 font-mono text-[9px] text-alabaster-400">
            <span>atualizado há 40 s</span>
            <span>próxima 18:00</span>
          </p>
        </div>
      </div>
    </div>
  );
}
