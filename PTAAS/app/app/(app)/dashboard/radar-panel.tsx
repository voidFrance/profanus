"use client";

import { useCallback, useRef } from "react";
import { AsciiRadar } from "@/components/ascii-radar";

/**
 * Radar do dashboard com leitura de frame sincronizada a <=4 Hz.
 * A escrita é feita directamente no DOM para não re-renderizar a página a cada frame.
 */
export function RadarPanel() {
  const frameReadoutRef = useRef<HTMLSpanElement | null>(null);
  const emaRef = useRef<number | null>(null);
  const lastUiSyncRef = useRef(0);

  const handleFrame = useCallback((ms: number) => {
    const next = emaRef.current === null ? ms : emaRef.current * 0.85 + ms * 0.15;
    emaRef.current = next;
    const now = performance.now();
    if (now - lastUiSyncRef.current >= 250 || lastUiSyncRef.current === 0) {
      lastUiSyncRef.current = now;
      if (frameReadoutRef.current) {
        frameReadoutRef.current.textContent = `${next.toFixed(2)} ms/frame`;
      }
    }
  }, []);

  return (
    <>
      <div className="flex items-center justify-between border-b border-line px-3 py-2 font-mono text-xs text-text-dim">
        <span className="inline-flex items-center gap-2">
          {/* pulse-ring from svg-spinners (MIT) via thinkui */}
          <svg
            aria-hidden="true"
            className="h-3 w-3 text-ok motion-reduce:hidden"
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path
              d="M12,1A11,11,0,1,0,23,12,11,11,0,0,0,12,1Zm0,20a9,9,0,1,1,9-9A9,9,0,0,1,12,21Z"
              transform="matrix(0 0 0 0 12 12)"
            >
              <animateTransform
                attributeName="transform"
                calcMode="spline"
                dur="1.2s"
                keySplines=".52,.6,.25,.99"
                repeatCount="indefinite"
                type="translate"
                values="12 12;0 0"
              />
              <animateTransform
                additive="sum"
                attributeName="transform"
                calcMode="spline"
                dur="1.2s"
                keySplines=".52,.6,.25,.99"
                repeatCount="indefinite"
                type="scale"
                values="0;1"
              />
              <animate
                attributeName="opacity"
                calcMode="spline"
                dur="1.2s"
                keySplines=".52,.6,.25,.99"
                repeatCount="indefinite"
                values="1;0"
              />
            </path>
          </svg>
          <span>RADAR // 120×60 GLIFOS</span>
        </span>
        <span ref={frameReadoutRef} className="tabular-nums text-ok">
          1 frame
        </span>
      </div>
      <div className="p-2">
        <AsciiRadar cells={120} onFrame={handleFrame} />
      </div>
    </>
  );
}
