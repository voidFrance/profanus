"use client";

import { useReducedSafe } from "@/components/landing/motion-kit";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useInView } from "motion/react";
import { Frame } from "@/components/hud/frame";
import { Readout, ScanMeter } from "@/components/hud/readout";

type ChipTone = "crit" | "high" | "med";

const CHIP_CLASS: Record<ChipTone, string> = {
  crit: "border-crit text-crit",
  high: "border-high text-high",
  med: "border-med text-med",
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
      className={`inline-flex shrink-0 items-center gap-1.5 border px-1.5 py-0.5 font-mono text-micro font-medium uppercase ${CHIP_CLASS[tone]}`}
    >
      <span aria-hidden="true" className="size-1.5 bg-current" />
      {children}
    </span>
  );
}

/** Marca de varredura em curso: bloco quadrado a piscar (estático em reduced-motion). */
function ScanSpinner() {
  return <span aria-hidden="true" className="cursor-blink size-1.5 w-1.5 text-ember-text" />;
}

/**
 * Frame de consola em miniatura (HUD), vivo: um alvo novo entra, é varrido,
 * resolve em severidade e sai. Dados simulados, marcados como exemplo.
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

  const pct = live ? (showNew ? Math.round(progress * 100) : 100) : 64;
  const targets = showNew ? 13 : 12;
  const running = scanning ? 3 : 2;

  return (
    <div ref={rootRef} className={className}>
      <Frame crosshairs header={`> VARREDURA ${pct}%`} meta="//ALVO_04">
        <div className="flex items-center gap-2 border-b border-void-700 bg-void-850 px-3 py-2">
          <span aria-hidden="true" className="flex items-center gap-1">
            <span className="size-2 bg-void-600" />
            <span className="size-2 bg-void-700" />
            <span className="size-2 bg-void-800" />
          </span>
          <span className="mx-auto flex h-5 w-full max-w-[15rem] items-center justify-center gap-1.5 overflow-hidden border border-void-700 bg-void-900 px-2 font-mono text-micro text-alabaster-400">
            <span aria-hidden="true" className="size-1 bg-ok" />
            <span className="truncate">app.profanus.io/alvos</span>
          </span>
          <span aria-hidden="true" className="w-10" />
        </div>

        <div className="p-3 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-body font-medium text-alabaster-100">Alvos</p>
            <p className="flex items-center gap-2 font-mono text-micro font-medium uppercase text-alabaster-400">
              <span aria-hidden="true" className="size-1.5 bg-ok" />
              exemplo
            </p>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border border-void-700 px-3 py-2 font-mono text-micro tabular-nums">
            <Readout k="ALVOS" v={<span key={targets} className={live ? "console-row-in inline-block" : undefined}>{targets}</span>} />
            <Readout k="CRÍTICOS" v={1} />
            <Readout k="EM CURSO" v={<span key={running} className={live ? "console-row-in inline-block" : undefined}>{running}</span>} />
          </div>

          <div className="mt-3 border border-void-700">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 border-b border-void-700 bg-void-850 px-3 py-2 font-mono text-micro font-medium uppercase text-alabaster-400">
              <span>Alvo</span>
              <span>Severidade</span>
            </div>
            <ul className="divide-y divide-void-700">
              {showNew ? (
                <li className="console-row-in grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 bg-ember-wash px-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-micro text-alabaster-100">checkout.loja.com.br</p>
                    {resolved ? (
                      <p className="mt-1 truncate font-mono text-micro text-alabaster-400">verificado · agora</p>
                    ) : (
                      <div className="mt-2 max-w-[14rem]">
                        <ScanMeter value={progress} label="VARREDURA" cells={16} />
                      </div>
                    )}
                  </div>
                  {resolved ? (
                    <span key="chip" className="console-row-in">
                      <SeverityChip tone="high">alta</SeverityChip>
                    </span>
                  ) : (
                    <span className="flex items-center gap-2 font-mono text-micro font-medium uppercase text-ember-text">
                      <ScanSpinner />a varrer
                    </span>
                  )}
                </li>
              ) : null}
              {TARGETS.slice(0, showNew ? 2 : 3).map((target) => (
                <li key={target.host} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-3">
                  <div className="min-w-0">
                    <p className="truncate font-mono text-micro text-alabaster-100" title={target.host}>
                      {target.host}
                    </p>
                    <p className="mt-1 truncate font-mono text-micro text-alabaster-400">{target.state}</p>
                  </div>
                  <SeverityChip tone={target.tone}>{target.label}</SeverityChip>
                </li>
              ))}
            </ul>
          </div>

          <p className="mt-3 flex items-center justify-between gap-3 font-mono text-micro text-alabaster-400">
            <span>dados simulados</span>
            <span className="tabular-nums">próxima 18:00</span>
          </p>
        </div>
      </Frame>
    </div>
  );
}
