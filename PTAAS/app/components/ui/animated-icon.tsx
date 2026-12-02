"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useInView, useReducedMotion } from "motion/react";

/**
 * Ícones de linha animados.
 *
 * Traços de search, shield, document, link, alert, cloud e calendar vêm do
 * conjunto Material Line Icons (line-md, MIT — github.com/cyberalien/line-md),
 * obtidos via ThinkUI; globe, key, radar e bug foram desenhados no mesmo estilo
 * (24×24, traço 2, pontas redondas); wallet também. A moeda da wallet (`ai-coin`)
 * não tem micro-movimento próprio: quem a anima é o pai (ver .wallet-chip).
 *
 * Comportamento: o ícone desenha-se traço a traço quando entra no ecrã
 * (stroke-dashoffset, CSS) e depois mantém um micro-movimento próprio (lupa a
 * varrer, globo a girar, ponto do alerta a piscar…). SSR, sem JS e
 * prefers-reduced-motion: ícone já desenhado e parado.
 */

export type AnimatedIconName =
  | "search"
  | "shield"
  | "document"
  | "link"
  | "alert"
  | "cloud"
  | "calendar"
  | "globe"
  | "key"
  | "radar"
  | "bug"
  | "wallet";

interface Stroke {
  d: string;
  /** atraso do traço em ms */
  at: number;
  /** duração do traço em ms */
  dur: number;
  /** classe extra (para o micro-movimento) */
  part?: string;
  fill?: boolean;
}

const ICONS: Record<AnimatedIconName, Stroke[]> = {
  search: [
    { d: "M10.76 13.24c-2.34 -2.34 -2.34 -6.14 0 -8.49c2.34 -2.34 6.14 -2.34 8.49 0c2.34 2.34 2.34 6.14 0 8.49c-2.34 2.34 -6.14 2.34 -8.49 0Z", at: 0, dur: 500 },
    { d: "M10.5 13.5l-7.5 7.5", at: 500, dur: 200 },
  ],
  shield: [
    { d: "M12 2l-8 3.5v6.5c0 3.5 3.5 8 8 10c4.5 -1 8 -6.5 8 -10v-6.5l-8 -3.5Z", at: 0, dur: 600 },
    { d: "M8.5 12l2.5 2.5l4.5 -5", at: 620, dur: 260, part: "ai-check" },
  ],
  document: [
    { d: "M13.5 3l5.5 5.5v11.5c0 0.55 -0.45 1 -1 1h-12c-0.55 0 -1 -0.45 -1 -1v-16c0 -0.55 0.45 -1 1 -1Z", at: 0, dur: 600 },
    { d: "M14 3.5v4.5h4.5", at: 600, dur: 200 },
    { d: "M9 13h6", at: 800, dur: 200, part: "ai-line" },
    { d: "M9 17h3", at: 1000, dur: 200, part: "ai-line" },
  ],
  link: [
    { d: "M13 6l2 -2c1 -1 3 -1 4 0l1 1c1 1 1 3 0 4l-5 5c-1 1 -3 1 -4 0", at: 0, dur: 500, part: "ai-link-a" },
    { d: "M11 18l-2 2c-1 1 -3 1 -4 0l-1 -1c-1 -1 -1 -3 0 -4l5 -5c1 -1 3 -1 4 0", at: 200, dur: 500, part: "ai-link-b" },
  ],
  alert: [
    { d: "M12 3l9 17h-18l9 -17Z", at: 0, dur: 600 },
    { d: "M12 10v4", at: 700, dur: 200 },
    { d: "M12 17v0.01", at: 700, dur: 200, part: "ai-blink" },
  ],
  cloud: [
    { d: "M12 19h-5c-2.5 0 -4 -2 -4 -4c0 -2 1.5 -4 4 -4c1 0 1.5 0.5 1.5 0.5M12 19h5c2.5 0 4 -2 4 -4c0 -2 -1.5 -4 -4 -4c-1 0 -1.5 0.5 -1.5 0.5", at: 0, dur: 500 },
    { d: "M7 11v-1c0 -2.5 2 -5 5 -5M17 11v-1c0 -2.5 -2 -5 -5 -5", at: 500, dur: 400 },
  ],
  calendar: [
    { d: "M5 5h14c0.55 0 1 0.45 1 1v13c0 0.55 -0.45 1 -1 1h-14c-0.55 0 -1 -0.45 -1 -1v-13c0 -0.55 0.45 -1 1 -1Z", at: 0, dur: 600 },
    { d: "M4 10h16", at: 600, dur: 200 },
    { d: "M8 3v4M16 3v4", at: 700, dur: 200 },
    { d: "M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01", at: 900, dur: 200, part: "ai-blink" },
  ],
  globe: [
    { d: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0 -18Z", at: 0, dur: 600 },
    { d: "M3.5 9h17M3.5 15h17", at: 500, dur: 300 },
    { d: "M12 3c-2.5 2.5 -3.5 5.5 -3.5 9s1 6.5 3.5 9c2.5 -2.5 3.5 -5.5 3.5 -9s-1 -6.5 -3.5 -9Z", at: 650, dur: 450, part: "ai-meridian" },
  ],
  key: [
    { d: "M11 12a3.5 3.5 0 1 0 -7 0a3.5 3.5 0 1 0 7 0Z", at: 0, dur: 500 },
    { d: "M11 12h9M17 12v3M20 12v2", at: 450, dur: 350, part: "ai-key-teeth" },
  ],
  radar: [
    { d: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0 -18Z", at: 0, dur: 600 },
    { d: "M12 7.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0 -9Z", at: 300, dur: 400 },
    { d: "M12 12l6 -6", at: 650, dur: 200, part: "ai-sweep" },
  ],
  bug: [
    { d: "M9 8.5c0 -1.66 1.34 -3 3 -3s3 1.34 3 3v6c0 1.66 -1.34 3 -3 3s-3 -1.34 -3 -3Z", at: 0, dur: 500 },
    { d: "M12 11v6.5M9 11h6", at: 450, dur: 200 },
    { d: "M9 10l-3 -1.5M15 10l3 -1.5M9 13h-3.5M15 13h3.5M9 16l-3 1.5M15 16l3 1.5", at: 600, dur: 300, part: "ai-legs" },
    { d: "M10 5.5l-1 -2M14 5.5l1 -2", at: 850, dur: 150 },
  ],
  wallet: [
    { d: "M4 8h15c0.55 0 1 0.45 1 1v10c0 0.55 -0.45 1 -1 1h-15c-0.55 0 -1 -0.45 -1 -1v-10c0 -0.55 0.45 -1 1 -1Z", at: 0, dur: 600 },
    { d: "M5 8l10 -4l1.6 4", at: 500, dur: 250 },
    { d: "M20 12h-3.5c-0.83 0 -1.5 0.67 -1.5 1.5s0.67 1.5 1.5 1.5h3.5", at: 700, dur: 250 },
    { d: "M9 0.5a1.5 1.5 0 1 0 0 3a1.5 1.5 0 1 0 0 -3Z", at: 900, dur: 250, part: "ai-coin" },
  ],
};

export function AnimatedIcon({
  name,
  className = "",
  delay = 0,
  idle = true,
  label,
  x,
  y,
  size,
}: {
  /** posição/tamanho quando aninhado noutro SVG */
  x?: number;
  y?: number;
  size?: number;
  name: AnimatedIconName;
  className?: string;
  /** atraso extra antes de desenhar (ms) — útil em listas escalonadas */
  delay?: number;
  /** manter o micro-movimento depois de desenhado */
  idle?: boolean;
  /** quando o ícone transmite informação sozinho */
  label?: string;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const state = !mounted || reduced ? "static" : inView ? "in" : "out";

  return (
    <svg
      ref={ref}
      viewBox="0 0 24 24"
      {...(x !== undefined ? { x } : {})}
      {...(y !== undefined ? { y } : {})}
      {...(size !== undefined ? { width: size, height: size } : {})}
      className={`ai ai-${name} ${idle ? "ai-idle" : ""} ${className}`}
      data-state={state}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      strokeLinejoin="miter"
      style={{ "--ai-delay": `${delay}ms` } as CSSProperties}
    >
      {ICONS[name].map((s, i) => (
        <path
          key={i}
          d={s.d}
          pathLength={1}
          className={`ai-stroke ${s.part ?? ""}`}
          style={{ "--ai-at": `${s.at}ms`, "--ai-dur": `${s.dur}ms` } as CSSProperties}
        />
      ))}
    </svg>
  );
}
