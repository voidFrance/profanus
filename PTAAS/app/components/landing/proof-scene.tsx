"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import { DEMO_FINDING } from "@/components/landing/finding-demo";
import {
  mountProofScene,
  PHASES,
  SCENE_END,
  type ProofSceneHandle,
} from "@/components/landing/proof-scene-engine";
import { useEvidenceHash } from "@/components/landing/use-evidence-hash";

type SceneState = "loading" | "ready" | "fallback";

/**
 * A selagem da prova presa na tela: a rolagem do mouse é o relógio da cena.
 * Rolar para baixo monta o documento, acende o vazamento, gira o redemoinho
 * e sela o hash; rolar para cima desfaz. Clicar na cena solta uma onda de choque.
 */
export function ProofScene() {
  const wrapRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<ProofSceneHandle | null>(null);
  const hash = useEvidenceHash(DEMO_FINDING);
  const reduced = Boolean(useReducedMotion());
  const [phase, setPhase] = useState(0);
  const [state, setState] = useState<SceneState>("loading");

  const { scrollYProgress } = useScroll({ target: wrapRef, offset: ["start start", "end end"] });
  const bar = useTransform(scrollYProgress, [0, 1], [0, 1]);

  useMotionValueEvent(scrollYProgress, "change", (value) => {
    handleRef.current?.seek(value * (SCENE_END + 0.6));
  });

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
          controlled: true,
          onPhase: setPhase,
        });
        handleRef.current.seek(scrollYProgress.get() * (SCENE_END + 0.6));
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
  }, [hash, reduced, scrollYProgress]);

  const label = PHASES[phase]?.label ?? "";

  return (
    <section
      ref={wrapRef}
      aria-labelledby="selagem-title"
      className={reduced ? "relative" : "relative h-[320svh]"}
    >
      <div className={reduced ? "relative" : "sticky top-0 flex h-[100svh] flex-col"}>
        <div className="mx-auto flex w-full max-w-[1180px] items-end justify-between gap-6 px-5 pb-5 pt-24 sm:px-6">
          <h2
            id="selagem-title"
            className="font-display text-[clamp(1.6rem,3vw,2.6rem)] font-semibold leading-[1.05] tracking-[-0.04em] text-alabaster-100"
          >
            Role para selar a prova.
          </h2>
          <span className="hidden font-mono text-[13px] tabular-nums text-alabaster-400 sm:block">
            fase <span className="text-ember">{phase + 1}</span>/4
          </span>
        </div>

        <figure className="relative mx-auto flex min-h-0 w-full max-w-[1180px] flex-1 flex-col px-5 pb-6 sm:px-6">
          <div className="relative min-h-[360px] flex-1 overflow-hidden rounded-[10px] border border-void-700 bg-void-950">
            <canvas
              ref={canvasRef}
              aria-hidden="true"
              data-testid="proof-scene"
              data-state={state}
              data-phase={phase}
              className="absolute inset-0 block h-full w-full cursor-crosshair"
            />
            {state === "fallback" ? (
              <p className="absolute inset-0 grid place-items-center px-6 text-center font-mono text-sm text-ember-hot">
                {hash}
              </p>
            ) : null}
            <motion.span
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[2px] origin-left bg-ember"
              style={{ scaleX: bar }}
            />
          </div>
          <figcaption className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[14px] text-alabaster-300">
            <span aria-live="off">{label}</span>
            <span className="hidden text-alabaster-400 sm:inline">Clique na cena para mandar uma onda de choque.</span>
          </figcaption>
          <p className="sr-only">
            Animação controlada pela rolagem: o pedido e a resposta do achado de
            exemplo aparecem como texto, o trecho que vaza dados de outra
            organização acende, e o texto se transforma no hash SHA-256 que sela a prova.
          </p>
        </figure>
      </div>
    </section>
  );
}
