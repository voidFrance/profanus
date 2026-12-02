"use client";

import { useEffect, useRef, useState } from "react";
import { TerminalCursor } from "@/components/fx/terminal-cursor";

/**
 * Cortina de boot: contador mono 000→100 + barra ember, corte seco para cima.
 * A coreografia (subir, esconder, revelar o herói) é toda CSS em landing.css —
 * este componente só marca os dígitos e a barra. O rAF usa o tempo da página
 * (timestamp relativo ao time origin), então a contagem fica em fase com a
 * cortina mesmo se a hidratação atrasar. Sem JS: cortina sobe igual, dígitos
 * ficam em 000. aria-hidden: decorativa. reduced-motion: nem marca dígitos
 * (a cortina nem entra em cena — display none em landing.css).
 * Ao fim de boot-hide a cortina sai do DOM: escondida, ela ainda era uma
 * camada fixa de ecrã inteiro (grão + scanlines) que o compositor redesenhava
 * a cada frame — o maior custo da landing em vídeo integrado. Se a hidratação
 * chega depois do fim (PC lento), o animationend já passou: getAnimations()
 * diz o estado real.
 */
export function BootCounter() {
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(false);
  const curtainRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = curtainRef.current;
    if (!el || typeof el.getAnimations !== "function") return;
    const hide = el
      .getAnimations()
      .find((a) => a instanceof CSSAnimation && a.animationName === "boot-hide");
    // Sem animação: já terminou e saiu da lista, ou reduced-motion (display none).
    if (!hide) {
      setDone(true);
      return;
    }
    let alive = true;
    hide.finished.then(
      () => alive && setDone(true),
      () => {}, // cancelada (desmontagem): nada a fazer
    );
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let id = 0;
    const tick = (ts: number) => {
      // 900ms = --boot-count em landing.css (dur-5 * 1.5).
      const p = Math.min(1, ts / 900);
      setPct(Math.round(p * 100));
      if (p < 1) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  if (done) return null;

  return (
    <div
      ref={curtainRef}
      aria-hidden="true"
      className="boot-curtain grain scanlines"
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === "boot-hide") setDone(true);
      }}
    >
      <div className="mx-auto w-full max-w-[1440px] px-4 pb-3 md:px-5 lg:px-8">
        <p className="hud-micro mb-2 flex items-center gap-1.5">
          <span>SIS_BOOT</span>
          <TerminalCursor />
        </p>
        <p className="boot-count font-bold text-alabaster-100">
          {String(pct).padStart(3, "0")}
        </p>
      </div>
      <div className="boot-bar" style={{ transform: `scaleX(${pct / 100})` }} />
    </div>
  );
}
