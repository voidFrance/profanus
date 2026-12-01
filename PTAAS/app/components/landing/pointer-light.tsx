"use client";

/**
 * Luz de ponteiro para um cartão RSC: ilha folha que se liga ao elemento pai.
 * O pai precisa de `relative isolate overflow-hidden`; a luz fica por baixo
 * do conteúdo (z -1) e só mexe em transform/opacity via --px/--py.
 * Inerte em ponteiro grosso e reduced-motion (usePointerField não arma).
 */

import { useLayoutEffect, useRef } from "react";
import { usePointerField } from "@/lib/device";

export function PointerLight() {
  const selfRef = useRef<HTMLSpanElement | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);

  // Layout effect corre antes do effect passivo de usePointerField.
  useLayoutEffect(() => {
    hostRef.current = selfRef.current?.parentElement ?? null;
  }, []);
  usePointerField(hostRef);

  return <span ref={selfRef} aria-hidden="true" className="pointer-light" />;
}
