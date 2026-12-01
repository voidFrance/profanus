"use client";

import { Children, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { STAGGER } from "@/lib/motion";
import "./magic-bento.css";

/* Porte do MagicBento (React Bits) para a grelha de métricas do Painel.
   Mantido: brilho de aresta que atravessa os cartões, foco de luz no cartão sob o
   ponteiro, onda de clique, pressão e entrada escalonada. Retirado: tilt, magnetismo,
   partículas, onda de entrada e visuais de demonstração. A entrada é CSS puro. O conteúdo vem de quem usa. */

interface MagicBentoProps {
  children: ReactNode;
  className?: string | undefined;
  "aria-label"?: string | undefined;
}

interface CellState {
  hot: number;
  press: number;
  vpress: number;
  written: Record<string, string>;
}

const SPOT_RADIUS = 280;

export function MagicBento({ children, className, "aria-label": ariaLabel }: MagicBentoProps) {
  const rootRef = useRef<HTMLElement>(null);
  const items = Children.toArray(children);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    const motion = !reduced;
    const cells = Array.from(root.querySelectorAll<HTMLElement>(":scope > .magic-bento__cell"));

    const pointer = { x: -1e5, y: -1e5, inside: false, down: -1 };
    const light = { x: -1e5, y: -1e5, near: 0, ready: false };
    const wave = { x: 0, y: 0, t: -1, duration: 0.9, reach: 600 };
    const states: CellState[] = cells.map(() => ({ hot: 0, press: 1, vpress: 0, written: {} }));
    let rects: DOMRect[] = [];
    let bounds: DOMRect | null = null;
    let dirty = true;
    let raf = 0;
    let last = 0;
    let visible = true;

    const write = (el: HTMLElement, state: CellState, name: string, value: string) => {
      if (state.written[name] === value) return;
      state.written[name] = value;
      el.style.setProperty(name, value);
    };

    const measure = () => {
      dirty = false;
      bounds = root.getBoundingClientRect();
      rects = cells.map((cell) => cell.getBoundingClientRect());
    };

    const startWave = (x: number, y: number, duration: number) => {
      if (!motion || !bounds) return;
      wave.x = x;
      wave.y = y;
      wave.t = 0;
      wave.duration = duration;
      wave.reach =
        Math.max(
          Math.hypot(x - bounds.left, y - bounds.top),
          Math.hypot(x - bounds.right, y - bounds.top),
          Math.hypot(x - bounds.left, y - bounds.bottom),
          Math.hypot(x - bounds.right, y - bounds.bottom),
        ) + 120;
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = Math.min(0.05, (now - last) / 1000 || 0);
      last = now;
      if (dirty) measure();
      let busy = false;

      const margin = SPOT_RADIUS * 0.5;
      const near =
        finePointer &&
        pointer.inside &&
        bounds &&
        pointer.x > bounds.left - margin &&
        pointer.x < bounds.right + margin &&
        pointer.y > bounds.top - margin &&
        pointer.y < bounds.bottom + margin
          ? 1
          : 0;
      if (!light.ready && near) {
        light.x = pointer.x;
        light.y = pointer.y;
        light.ready = true;
      }
      const follow = motion ? 1 - Math.exp(-dt / 0.05) : 1;
      light.x += (pointer.x - light.x) * follow;
      light.y += (pointer.y - light.y) * follow;
      light.near += (near - light.near) * (1 - Math.exp(-dt / (near > light.near ? 0.12 : 0.4)));
      if (Math.abs(near - light.near) < 0.002) light.near = near;
      else busy = true;
      if (Math.abs(pointer.x - light.x) + Math.abs(pointer.y - light.y) > 0.3) busy = true;

      let waveRadius = 0;
      let waveAlpha = 0;
      if (wave.t >= 0) {
        wave.t += dt;
        const progress = Math.min(1, wave.t / wave.duration);
        waveRadius = wave.reach * (1 - Math.pow(1 - progress, 2.2));
        waveAlpha = Math.pow(1 - progress, 1.3);
        if (progress >= 1) {
          wave.t = -1;
          waveAlpha = 0;
        } else busy = true;
      }

      const steps = Math.max(1, Math.ceil(dt / (1 / 240)));
      const h = dt / steps;

      cells.forEach((cell, index) => {
        const rect = rects[index];
        const state = states[index];
        if (!rect || !state) return;
        const lx = light.x - rect.left;
        const ly = light.y - rect.top;
        const px = pointer.x - rect.left;
        const py = pointer.y - rect.top;
        const inside =
          finePointer && pointer.inside && px >= 0 && py >= 0 && px <= rect.width && py <= rect.height;

        const hotTarget = inside ? 1 : 0;
        state.hot += (hotTarget - state.hot) * (1 - Math.exp(-dt / (hotTarget > state.hot ? 0.14 : 0.32)));
        if (Math.abs(hotTarget - state.hot) < 0.002) state.hot = hotTarget;
        else busy = true;

        const pressTarget = pointer.down === index && motion ? 0.985 : 1;
        for (let step = 0; step < steps; step++) {
          state.vpress += (420 * (pressTarget - state.press) - 28 * state.vpress) * h;
          state.press += state.vpress * h;
        }
        if (Math.abs(pressTarget - state.press) < 0.0002 && Math.abs(state.vpress) < 0.001) {
          state.press = pressTarget;
          state.vpress = 0;
        } else busy = true;

        write(cell, state, "--mb-x", `${lx.toFixed(1)}px`);
        write(cell, state, "--mb-y", `${ly.toFixed(1)}px`);
        write(cell, state, "--mb-near", light.near.toFixed(3));
        write(cell, state, "--mb-hot", state.hot.toFixed(3));
        write(cell, state, "--mb-press", state.press.toFixed(4));
        write(cell, state, "--mb-wx", `${(wave.x - rect.left).toFixed(1)}px`);
        write(cell, state, "--mb-wy", `${(wave.y - rect.top).toFixed(1)}px`);
        write(cell, state, "--mb-wr", `${waveRadius.toFixed(1)}px`);
        write(cell, state, "--mb-wa", waveAlpha.toFixed(3));
      });

      if (busy && visible) raf = requestAnimationFrame(frame);
    };

    const wake = () => {
      if (raf || !visible) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    const cellIndex = (target: EventTarget | null) => {
      if (!(target instanceof Element)) return -1;
      const cell = target.closest(".magic-bento__cell");
      return cell instanceof HTMLElement ? cells.indexOf(cell) : -1;
    };

    const onPointerMove = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.inside = true;
      wake();
    };
    const onPointerOut = (event: PointerEvent) => {
      if (event.relatedTarget) return;
      pointer.inside = false;
      pointer.down = -1;
      wake();
    };
    const onPointerDown = (event: PointerEvent) => {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      pointer.inside = event.pointerType === "mouse";
      pointer.down = cellIndex(event.target);
      wake();
    };
    const release = () => {
      if (pointer.down < 0) return;
      pointer.down = -1;
      wake();
    };
    const onClick = (event: MouseEvent) => {
      const index = cellIndex(event.target);
      const cell = cells[index];
      if (!cell) return;
      if (dirty) measure();
      if (event.detail === 0) {
        const rect = cell.getBoundingClientRect();
        startWave(rect.left + rect.width / 2, rect.top + rect.height / 2, 0.9);
      } else startWave(event.clientX, event.clientY, 0.9);
      wake();
    };
    const onScroll = () => {
      dirty = true;
      wake();
    };

    const resizeObserver = new ResizeObserver(onScroll);
    resizeObserver.observe(root);

    const visibility = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) onScroll();
    });
    visibility.observe(root);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", release, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    window.addEventListener("resize", onScroll, { passive: true });
    document.addEventListener("pointerout", onPointerOut);
    root.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      visibility.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", onScroll);
      document.removeEventListener("pointerout", onPointerOut);
      root.removeEventListener("click", onClick);
    };
  }, [items.length]);

  return (
    <section ref={rootRef} aria-label={ariaLabel} className={`magic-bento ${className ?? ""}`.trim()}>
      {items.map((child, index) => (
        <div
          key={index}
          className="magic-bento__cell"
          style={{ "--mb-delay": `${Math.round(index * STAGGER * 1000)}ms` } as CSSProperties}
        >
          {child}
          <span aria-hidden="true" className="magic-bento__light" />
          <span aria-hidden="true" className="magic-bento__border" />
        </div>
      ))}
    </section>
  );
}
