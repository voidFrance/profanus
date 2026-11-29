"use client";

import { useEffect, useRef, useState } from "react";
import { DEMO_FINDING } from "@/components/landing/finding-demo";
import { useEvidenceHash } from "@/components/landing/use-evidence-hash";

function clock(): string {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());
}

/**
 * Moldura de instrumento sobre o topo: cantos em colchete, telemetria da
 * demonstração (dados reais do achado de exemplo), relógio de São Paulo e a
 * posição do ponteiro nos cantos. Nada aqui finge estar ao vivo além do relógio
 * e do ponteiro, que são de fato ao vivo.
 */
export function HudFrame() {
  const hash = useEvidenceHash(DEMO_FINDING);
  const [time, setTime] = useState<string | null>(null);
  const x = useRef<HTMLSpanElement>(null);
  const y = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setTime(clock());
    const id = window.setInterval(() => setTime(clock()), 1000);
    const onMove = (event: PointerEvent) => {
      if (x.current) x.current.textContent = String(Math.round(event.clientX));
      if (y.current) y.current.textContent = String(Math.round(event.clientY));
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-3 z-0 hidden font-mono text-[12px] uppercase leading-[1.7] text-alabaster-400 lg:block">
      <span className="hud-corner left-0 top-0 border-l border-t" />
      <span className="hud-corner right-0 top-0 border-r border-t" />
      <span className="hud-corner bottom-0 left-0 border-b border-l" />
      <span className="hud-corner bottom-0 right-0 border-b border-r" />

      <div className="absolute left-5 top-24 max-w-[22rem] text-left">
        <p>{"//"} demonstração</p>
        <p>alvo · {DEMO_FINDING.target}</p>
        <p className="pl-3">posse · confirmada por TXT</p>
        <p className="pl-3">modo · somente leitura</p>
        <p>achado · {DEMO_FINDING.id} · crítico</p>
        <p>
          sha-256 · <span className="text-ember-hot">{hash ? `${hash.slice(0, 12)}…` : "calculando"}</span>
        </p>
      </div>

      <div className="absolute right-5 top-24 text-right">
        <p>são paulo, <span className="tabular-nums text-alabaster-300">{time ?? "--:--:--"}</span></p>
      </div>

      <p className="absolute bottom-3 left-5 tabular-nums">
        x: <span ref={x}>0</span>
      </p>
      <p className="absolute bottom-3 right-5 tabular-nums">
        y: <span ref={y}>0</span>
      </p>
    </div>
  );
}
