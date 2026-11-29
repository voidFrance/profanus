"use client";

import { useReducedSafe } from "@/components/landing/motion-kit";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useInView } from "motion/react";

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

/** Ciclo da demo, em ticks de 250 ms: entra → varre → resolve → sai. */
const CYCLE = 44;
const ENTER_AT = 4;
const RESOLVE_AT = 28;
const LEAVE_AT = 42;

function SeverityChip({ tone, children }: { tone: ChipTone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-sm border px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] ${CHIP_CLASS[tone]}`}
    >
      {children}
    </span>
  );
}

/** Ícone de varredura em curso — eos-icons `loading` (MIT, via ThinkUI), SMIL puro. */
function ScanSpinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3 text-ember-hot">
      <path
        fill="currentColor"
        opacity=".35"
        d="M12 2A10 10 0 1 0 22 12A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8A8 8 0 0 1 12 20Z"
      />
      <path fill="currentColor" d="M20 12h2A10 10 0 0 0 12 2V4A8 8 0 0 1 20 12Z">
        <animateTransform
          attributeName="transform"
          dur="0.9s"
          from="0 12 12"
          repeatCount="indefinite"
          to="360 12 12"
          type="rotate"
        />
      </path>
    </svg>
  );
}

/**
 * Frame de consola em miniatura, vivo: um alvo novo entra, é varrido,
 * resolve em severidade e sai; o contador "atualizado há" corre.
 * Pausa fora do viewport e com o separador oculto. Reduced-motion e SSR
 * mostram o frame estático (os três alvos de sempre).
 */
export function ConsoleFrame({ className = "" }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inView = useInView(rootRef, { margin: "0px 0px -5% 0px" });
  const reduced = useReducedSafe();
  const [tick, setTick] = useState(-1);
  const live = !reduced && tick >= 0;

  useEffect(() => {
    if (reduced || !inView) return;
    let id = 0;
    const start = () => {
      window.clearInterval(id);
      if (document.hidden) return;
      id = window.setInterval(() => setTick((t) => t + 1), 250);
    };
    start();
    document.addEventListener("visibilitychange", start);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", start);
    };
  }, [reduced, inView]);

  const phase = tick < 0 ? -1 : tick % CYCLE;
  const showNew = live && phase >= ENTER_AT && phase < LEAVE_AT;
  const resolved = live && phase >= RESOLVE_AT;
  const progress = live
    ? Math.min(1, Math.max(0, (phase - ENTER_AT) / (RESOLVE_AT - ENTER_AT)))
    : 0;
  const scanning = showNew && !resolved;
  const seconds = live ? 40 + Math.floor(tick / 4) % 20 : 40;

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      {/* Halo de calor atrás do metal — luz, não decoração. */}
      <div
        aria-hidden="true"
        className="console-halo pointer-events-none absolute -inset-10 z-0"
      />
      <div className="beam relative z-10 overflow-hidden rounded-xl border border-void-700 bg-void-900">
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
              <span aria-hidden="true" className="relative flex size-1.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-ok opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-1.5 rounded-full bg-ok" />
              </span>
              ao vivo
            </p>
          </div>

          <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-md border border-void-700 bg-void-700">
            {[
              { label: "Alvos", value: showNew ? 13 : 12, warm: false },
              { label: "Achados críticos", value: 1, warm: true },
              { label: "Varreduras a correr", value: scanning ? 3 : 2, warm: false },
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
                  <span key={metric.value} className={live ? "console-row-in inline-block" : undefined}>
                    {metric.value}
                  </span>
                </dd>
              </div>
            ))}
          </dl>

          <div
            className="relative mt-4 overflow-hidden rounded-md border border-void-700"
            data-paused={inView ? "false" : "true"}
          >
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-void-700 bg-void-850 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.14em] text-alabaster-400">
              <span>Alvo</span>
              <span>Severidade</span>
            </div>
            <ul className="relative divide-y divide-void-700">
              {showNew ? (
                <li className="console-row-in grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 bg-ember/[0.04] px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-[10.5px] leading-tight text-alabaster-100">
                      checkout.loja.com.br
                    </p>
                    {resolved ? (
                      <p className="mt-1 truncate font-mono text-[9px] text-alabaster-400">
                        verificado · agora
                      </p>
                    ) : (
                      <div className="mt-1.5 flex items-center gap-2">
                        <span className="h-[3px] w-24 overflow-hidden rounded-full bg-void-700">
                          <span
                            className="console-progress block h-full w-full rounded-full bg-ember"
                            style={{ transform: `scaleX(${progress})` } as CSSProperties}
                          />
                        </span>
                        <span className="font-mono text-[9px] tabular-nums text-alabaster-400">
                          {Math.round(progress * 100)}%
                        </span>
                      </div>
                    )}
                  </div>
                  {resolved ? (
                    <span key="chip" className="console-row-in">
                      <SeverityChip tone="high">alta</SeverityChip>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-ember-hot">
                      <ScanSpinner />a varrer
                    </span>
                  )}
                </li>
              ) : null}
              {TARGETS.slice(0, showNew ? 2 : 3).map((target) => (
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
            {scanning ? <div aria-hidden="true" className="console-scan" /> : null}
          </div>

          <p className="mt-3 flex items-center justify-between gap-3 font-mono text-[9px] text-alabaster-400">
            <span className="tabular-nums">atualizado há {seconds} s</span>
            <span>próxima 18:00</span>
          </p>
        </div>
      </div>
    </div>
  );
}
