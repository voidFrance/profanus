"use client";

import { useEffect, useRef } from "react";

const TICKS = 96;

/** Régua de leitura: os traços acendem em brasa conforme a página avança. */
export function ScrollRuler() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ticks = Array.from(el.children) as HTMLElement[];
    let raf = 0;
    const update = () => {
      raf = 0;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const lit = Math.round((max > 0 ? window.scrollY / max : 0) * TICKS);
      ticks.forEach((tick, i) => {
        tick.dataset.lit = i < lit ? "1" : "0";
      });
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="scroll-ruler hidden h-5 min-w-0 flex-1 items-end justify-between px-4 lg:flex"
    >
      {Array.from({ length: TICKS }, (_, i) => (
        <span key={i} className={i % 8 === 0 ? "h-full" : "h-2.5"} />
      ))}
    </div>
  );
}
