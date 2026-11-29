"use client";

import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { DEMO_FINDING } from "@/components/landing/finding-demo";
import {
  mountProofScene,
  PHASES,
  type ProofSceneHandle,
} from "@/components/landing/proof-scene-engine";
import { useEvidenceHash } from "@/components/landing/use-evidence-hash";

type SceneState = "loading" | "ready" | "fallback";

/**
 * Palco do topo: a evidência do achado sendo selada em 3D. Carrega o three
 * só no navegador e só quando o hash real já foi calculado.
 */
export function ProofScene() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<ProofSceneHandle | null>(null);
  const hash = useEvidenceHash(DEMO_FINDING);
  const reduced = Boolean(useReducedMotion());
  const [phase, setPhase] = useState(0);
  const [state, setState] = useState<SceneState>("loading");

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hash) return;
    let cancelled = false;

    (async () => {
      try {
        await document.fonts.ready;
        const three = await import("three");
        if (cancelled) return;
        const family =
          getComputedStyle(document.documentElement).getPropertyValue("--font-mono-face").trim() ||
          "ui-monospace, monospace";
        handleRef.current = mountProofScene(three, {
          canvas,
          request: DEMO_FINDING.request,
          response: DEMO_FINDING.response,
          hash,
          fontFamily: family,
          reducedMotion: reduced,
          onPhase: setPhase,
        });
        setState("ready");
      } catch {
        if (!cancelled) setState("fallback");
      }
    })();

    return () => {
      cancelled = true;
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, [hash, reduced]);

  const label = PHASES[phase]?.label ?? "";

  return (
    <figure className="relative overflow-hidden rounded-[10px] border border-void-700 bg-void-950">
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-testid="proof-scene"
        data-state={state}
        data-phase={phase}
        className="block h-[clamp(380px,44vw,500px)] w-full"
      />
      {state === "fallback" ? (
        <p className="absolute inset-0 grid place-items-center px-6 text-center font-mono text-sm text-ember-hot">
          {hash}
        </p>
      ) : null}
      <figcaption className="flex flex-wrap items-center justify-between gap-3 border-t border-void-700 bg-void-900/70 px-4 py-3 sm:px-5">
        <span aria-live="off" className="text-[13px] text-alabaster-300">
          <span className="mr-2 font-mono tabular-nums text-ember-hot">{phase + 1}/4</span>
          {label}
        </span>
        <button
          type="button"
          onClick={() => handleRef.current?.replay()}
          disabled={state !== "ready" || reduced}
          className="text-[13px] font-medium text-alabaster-300 underline decoration-void-600 underline-offset-4 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 hover-fine:decoration-ember disabled:hidden"
        >
          Ver de novo
        </button>
      </figcaption>
      <p className="sr-only">
        Animação: o pedido e a resposta do achado de exemplo aparecem como texto,
        o trecho que vaza dados de outra organização acende, e o texto se
        transforma no hash SHA-256 que sela a prova.
      </p>
    </figure>
  );
}
