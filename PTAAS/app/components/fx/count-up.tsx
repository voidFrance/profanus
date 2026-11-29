"use client";

import { useEffect, useRef } from "react";
import { useInView, useReducedMotion } from "motion/react";

interface CountUpProps {
  value: number;
  /** duração da subida, em segundos */
  duration?: number;
  delay?: number;
  className?: string;
}

const EASE_OUT_CUBIC = (t: number) => 1 - Math.pow(1 - t, 3);

/** Número que sobe ao entrar no ecrã. Intl pt-PT, tabular-nums. SSR mostra o valor final. */
export function CountUp({ value, duration = 1.2, delay = 0, className }: CountUpProps) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "-32px" });
  const reduced = useReducedMotion();
  const fmt = new Intl.NumberFormat("pt-PT");
  const final = fmt.format(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView) return;

    if (reduced) {
      el.textContent = final;
      return;
    }

    let raf = 0;
    let start = 0;
    const step = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / (duration * 1000));
      el.textContent = fmt.format(Math.round(EASE_OUT_CUBIC(t) * value));
      if (t < 1) raf = requestAnimationFrame(step);
    };

    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(step);
    }, delay * 1000);

    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [inView, reduced, value, duration, delay, final, fmt]);

  return (
    <span ref={ref} className={`tabular-nums ${className ?? ""}`} aria-label={final}>
      {final}
    </span>
  );
}
