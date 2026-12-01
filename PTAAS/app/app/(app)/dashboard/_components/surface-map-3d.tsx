"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { WebGLGate } from "@/components/webgl/webgl-gate";
import type { SurfaceCell } from "./surface-map-scene";

const SurfaceMapScene = dynamic(() => import("./surface-map-scene").then((m) => m.SurfaceMapScene), { ssr: false });

/**
 * Mapa de superfície: uma coluna por alvo, altura pela severidade máxima.
 * Só monta em ≥768px; abaixo disso a tabela de alvos já diz o mesmo.
 */
export function SurfaceMap3D({ cells }: { cells: SurfaceCell[] }) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  if (!wide || cells.length === 0) return null;

  const crit = cells.filter((c) => c.severity === "crit").length;
  const pending = cells.filter((c) => !c.verified).length;

  return (
    <section
      aria-labelledby="surface-title"
      className="overflow-hidden border border-border-hairline bg-surface-elevated"
    >
      <header className="flex items-center justify-between gap-4 border-b border-border-hairline px-4 py-3">
        <h2 id="surface-title" className="font-mono text-body font-medium text-alabaster-100">
          Superfície
        </h2>
        <span className="font-mono text-micro font-medium uppercase text-alabaster-400">
          Uma gaveta por alvo · clique para abrir · arraste para girar
        </span>
      </header>
      <p className="sr-only">
        {cells.length} alvos: {crit} com achado crítico, {pending} sem posse verificada. A lista de alvos abaixo tem o
        detalhe de cada um.
      </p>
      <WebGLGate
        className="h-[320px]"
        fallback={
          <p className="flex h-[320px] items-center px-4 text-sm text-alabaster-400">
            Sem WebGL neste navegador. A tabela de alvos abaixo mostra o mesmo.
          </p>
        }
        placeholder={<div className="h-[320px]" />}
        scene={(handle) => <SurfaceMapScene cells={cells} {...handle} />}
      />
    </section>
  );
}
