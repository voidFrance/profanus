"use client";

import { useEffect, useRef } from "react";

/**
 * Luz ambiente que segue o cursor no shell.
 * - radial ember 6% via color-mix (sem cor crua);
 * - rAF único com lerp, só corre enquanto há delta (zero custo parado);
 * - movimento por transform apenas;
 * - inerte em ponteiro grosso (touch) e prefers-reduced-motion.
 */
export function Spotlight() {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(pointer: coarse)").matches) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const SIZE = 840; // px, diâmetro do halo
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let visible = false;
    let idle = true;
    let raf = 0;

    const tick = () => {
      cx += (tx - cx) * 0.16;
      cy += (ty - cy) * 0.16;
      el.style.transform = `translate3d(${cx - SIZE / 2}px, ${cy - SIZE / 2}px, 0)`;
      if (Math.abs(tx - cx) > 0.1 || Math.abs(ty - cy) > 0.1) {
        raf = requestAnimationFrame(tick);
      } else {
        idle = true;
      }
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      tx = e.clientX;
      ty = e.clientY;
      if (!visible) {
        visible = true;
        cx = tx;
        cy = ty;
        el.style.opacity = "1";
      }
      if (idle) {
        idle = false;
        raf = requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 -z-10 h-[840px] w-[840px] motion-reduce:hidden"
      style={{
        opacity: "0",
        background:
          "radial-gradient(closest-side, color-mix(in srgb, var(--color-ember) 6%, transparent), transparent 72%)",
      }}
    />
  );
}
