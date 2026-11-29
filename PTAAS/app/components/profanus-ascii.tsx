"use client";

import { useEffect, useRef } from "react";
import { mountProfanusAscii } from "./profanus-ascii-engine";

/** Radar → escudo → PROFANUS em ASCII. O tamanho vem do `className`. */
export function ProfanusAscii({ className = "h-[420px] w-full" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    return mountProfanusAscii(ref.current);
  }, []);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label="Profanus: um radar e um escudo formados por caracteres"
      className={`block touch-pan-y ${className}`}
    />
  );
}
