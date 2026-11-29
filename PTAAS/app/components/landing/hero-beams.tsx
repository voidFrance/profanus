"use client";

import { useEffect, useRef } from "react";

/**
 * Feixes diagonais de luz brasa atrás do título. Desenhados num buffer de
 * baixa resolução e ampliados: o borrão sai de graça, sem filtro por frame.
 * 30 fps, pausa fora da tela, parado para quem pede menos movimento.
 */
const BEAMS = [
  { at: -0.62, width: 0.075, speed: 0.11, amp: 0.035, alpha: 0.9, hot: 0 },
  { at: -0.38, width: 0.05, speed: 0.17, amp: 0.025, alpha: 0.65, hot: 1 },
  { at: -0.12, width: 0.09, speed: 0.08, amp: 0.04, alpha: 0.85, hot: 0 },
  { at: 0.16, width: 0.045, speed: 0.14, amp: 0.03, alpha: 0.55, hot: 1 },
  { at: 0.4, width: 0.08, speed: 0.1, amp: 0.035, alpha: 0.75, hot: 0 },
  { at: 0.66, width: 0.055, speed: 0.16, amp: 0.03, alpha: 0.5, hot: 1 },
] as const;

export function HeroBeams() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const buffer = document.createElement("canvas");
    const bctx = buffer.getContext("2d");
    if (!bctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let visible = true;
    const pointer = { x: 0, tx: 0 };
    const t0 = performance.now();

    const draw = (t: number) => {
      const bw = buffer.width;
      const bh = buffer.height;
      bctx.clearRect(0, 0, bw, bh);
      const diag = Math.hypot(bw, bh);
      bctx.save();
      bctx.translate(bw / 2, bh / 2);
      bctx.rotate(-0.68);
      for (let i = 0; i < BEAMS.length; i++) {
        const beam = BEAMS[i]!;
        const center =
          (beam.at + Math.sin(t * beam.speed * 6.28 + i * 1.7) * beam.amp + pointer.x * 0.03) * diag;
        const half = beam.width * diag;
        const grad = bctx.createLinearGradient(center - half, 0, center + half, 0);
        const color = beam.hot ? "255,122,69" : "224,36,31";
        grad.addColorStop(0, `rgba(${color},0)`);
        grad.addColorStop(0.5, `rgba(${color},${beam.alpha})`);
        grad.addColorStop(1, `rgba(${color},0)`);
        bctx.fillStyle = grad;
        bctx.fillRect(center - half, -diag, half * 2, diag * 2);
      }
      bctx.restore();
      // Luz que vem de cima e morre antes do fim do herói.
      const fade = bctx.createLinearGradient(0, 0, 0, bh);
      fade.addColorStop(0, "rgba(5,5,6,0.1)");
      fade.addColorStop(0.55, "rgba(5,5,6,0.55)");
      fade.addColorStop(1, "rgba(5,5,6,1)");
      bctx.fillStyle = fade;
      bctx.fillRect(0, 0, bw, bh);

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(buffer, 0, 0, w, h);
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (now - last < 33) return;
      last = now;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      draw((now - t0) / 1000);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const start = () => {
      stop();
      if (!w) return;
      if (reduced.matches) draw(0);
      else if (visible && !document.hidden) raf = requestAnimationFrame(tick);
    };
    const resize = () => {
      const box = canvas.getBoundingClientRect();
      w = Math.round(box.width);
      h = Math.round(box.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buffer.width = Math.max(16, Math.round(w * 0.1));
      buffer.height = Math.max(16, Math.round(h * 0.1));
      start();
    };
    const onMove = (event: PointerEvent) => {
      pointer.tx = (event.clientX / window.innerWidth - 0.5) * 2;
    };

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      start();
    });
    seen.observe(canvas);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("visibilitychange", start);
    reduced.addEventListener("change", start);
    return () => {
      stop();
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("visibilitychange", start);
      reduced.removeEventListener("change", start);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
    />
  );
}
