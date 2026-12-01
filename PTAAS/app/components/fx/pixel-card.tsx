"use client";

import { useEffect, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from "react";
import "./pixel-card.css";

/**
 * Cartão de píxeis (porte do PixelCard do React Bits) nas cores do sistema.
 * As cores saem dos tokens CSS (`--color-ember*`), lidos no próprio cartão, para
 * seguirem o tema. Activa por hover/foco; o intro corre uma vez ao entrar na
 * vista. Com movimento reduzido: sem intro, sem cintilar, sem ondas — os
 * píxeis aparecem e somem sem deslocamento.
 */

interface Pixel {
  x: number;
  y: number;
  tint: number;
  size: number;
  phase: number;
  rate: number;
  jitter: number;
  presence: number;
  delay: number;
  mask: number;
}

interface Pulse {
  x: number;
  y: number;
  radius: number;
  power: number;
}

const APPEAR = 0.26;
const EXIT = 0.22;

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

const smoothstep = (e0: number, e1: number, v: number) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

const easeOutBack = (t: number) => {
  const c = 1.9;
  const u = t - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};

let probe: CanvasRenderingContext2D | null = null;
function toRgb(color: string): [number, number, number] {
  if (!probe) {
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = 1;
    probe = c.getContext("2d", { willReadFrequently: true });
  }
  if (!probe) return [207, 42, 32];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#cf2a20";
  probe.fillStyle = color;
  probe.fillRect(0, 0, 1, 1);
  const [r = 207, g = 42, b = 32] = probe.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

export interface PixelCardProps {
  /** Tokens CSS das cores dos píxeis; cada píxel sorteia um. */
  colorTokens?: readonly string[] | undefined;
  glowToken?: string | undefined;
  gap?: number | undefined;
  pixelSize?: number | undefined;
  /** 0–100; 0 deixa os píxeis parados. */
  speed?: number | undefined;
  revealDuration?: number | undefined;
  spotlight?: number | undefined;
  glow?: number | undefined;
  opacity?: number | undefined;
  /** 0–1: apaga o centro para os píxeis emoldurarem o conteúdo. */
  fade?: number | undefined;
  introDelay?: number | undefined;
  className?: string | undefined;
  style?: CSSProperties | undefined;
  children: ReactNode;
}

const DEFAULT_TOKENS = ["--color-ember", "--color-ember-hot", "--color-blood"] as const;

export function PixelCard({
  colorTokens = DEFAULT_TOKENS,
  glowToken = "--color-ember",
  gap = 6,
  pixelSize = 2,
  speed = 30,
  revealDuration = 600,
  spotlight = 0.5,
  glow = 0.4,
  opacity = 0.4,
  fade = 0.7,
  introDelay = 0,
  className = "",
  style,
  children,
}: PixelCardProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<{ setActive: (v: boolean) => void; isHovering: () => boolean } | null>(null);
  const [active, setActive] = useState(false);

  const settingsRef = useRef({
    colorTokens,
    glowToken,
    gap: Math.max(2, gap),
    speed: clamp(speed, 0, 100),
    pixelSize: Math.max(0.5, pixelSize),
    revealDuration: Math.max(50, revealDuration),
    spotlight: clamp(spotlight, 0, 1),
    glow: clamp(glow, 0, 1),
    opacity: clamp(opacity, 0, 1),
    fade: clamp(fade, 0, 1),
    introDelay: Math.max(0, introDelay),
  });

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = settingsRef.current;

    let alive = true;
    let raf = 0;
    let last = 0;
    let time = 0;
    let dt = 1 / 60;
    let visible = true;
    let width = 0;
    let height = 0;
    let ratio = 1;
    let key = "";
    let colors: string[] = [];
    let glowRgb: [number, number, number] = [207, 42, 32];
    let pixels: Pixel[] = [];
    let isActive = false;
    let changedAt = 0;
    let originX = 0;
    let originY = 0;
    let maxDistance = 1;
    let pointerX = 0;
    let pointerY = 0;
    let spotX = 0;
    let spotY = 0;
    let spotVX = 0;
    let spotVY = 0;
    let spotPower = 0;
    let hovering = false;
    let pulses: Pulse[] = [];
    let releaseAt = -1;
    let introAt = -1;

    const readColors = () => {
      const cs = getComputedStyle(container);
      colors = s.colorTokens.map((t) => cs.getPropertyValue(t).trim()).filter(Boolean);
      if (!colors.length) colors = ["#cf2a20"];
      glowRgb = toRgb(cs.getPropertyValue(s.glowToken).trim() || "#cf2a20");
    };

    const schedule = () => {
      const span = s.revealDuration / 1000;
      let far = 1;
      for (const p of pixels) far = Math.max(far, Math.hypot(p.x - originX, p.y - originY));
      maxDistance = far;
      for (const p of pixels) {
        const d = Math.hypot(p.x - originX, p.y - originY) / far;
        p.delay = isActive ? d * span * 0.82 + p.jitter * span * 0.18 : (1 - d) * span * 0.45 + p.jitter * span * 0.1;
      }
    };

    const build = () => {
      const rect = container.getBoundingClientRect();
      const w = Math.max(1, Math.round(rect.width));
      const h = Math.max(1, Math.round(rect.height));
      const r = Math.min(window.devicePixelRatio || 1, 2);
      const k = `${w}|${h}|${r}`;
      if (k === key) return;
      key = k;
      width = w;
      height = h;
      ratio = r;
      canvas.width = Math.round(w * r);
      canvas.height = Math.round(h * r);
      readColors();

      const columns = Math.floor((w - 1) / s.gap) + 1;
      const rows = Math.floor((h - 1) / s.gap) + 1;
      const offX = (w - (columns - 1) * s.gap) / 2;
      const offY = (h - (rows - 1) * s.gap) / 2;
      const near = Math.min(w, h) * 0.05;
      const farEdge = Math.min(w, h) * 0.42;
      const prev = pixels;
      const next: Pixel[] = [];
      for (let c = 0; c < columns; c++) {
        for (let row = 0; row < rows; row++) {
          const x = offX + c * s.gap;
          const y = offY + row * s.gap;
          const edge = Math.min(x, w - x, y, h - y);
          const t = clamp((edge - near) / (farEdge - near), 0, 1);
          next.push({
            x,
            y,
            tint: Math.floor(Math.random() * colors.length),
            size: s.pixelSize * (0.25 + Math.random() * 0.75),
            phase: Math.random() * Math.PI * 2,
            rate: 0.55 + Math.random() * 0.9,
            jitter: Math.random(),
            presence: prev[Math.min(next.length, prev.length - 1)]?.presence ?? 0,
            delay: 0,
            mask: 1 - s.fade * t * t * t * (t * (t * 6 - 15) + 10),
          });
        }
      }
      pixels = next;
      schedule();
    };

    const setActiveState = (value: boolean, x?: number, y?: number) => {
      if (isActive === value) return;
      isActive = value;
      changedAt = time;
      if (value) {
        originX = x ?? width / 2;
        originY = y ?? height / 2;
      }
      schedule();
      setActive(value);
      wake();
    };

    const draw = () => {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);

      let sum = 0;
      const elapsed = time - changedAt;
      for (const p of pixels) {
        const ready = reduce || elapsed >= p.delay;
        const target = isActive ? (ready ? 1 : 0) : ready ? 0 : p.presence;
        if (reduce) p.presence = target;
        else if (target > p.presence) p.presence = Math.min(1, p.presence + dt / APPEAR);
        else if (target < p.presence) p.presence = Math.max(0, p.presence - dt / EXIT);
        sum += p.presence;
      }
      const avg = pixels.length ? sum / pixels.length : 0;

      if (s.glow > 0 && avg > 0.001) {
        const [r, g, b] = glowRgb;
        const cx = spotPower > 0.01 ? spotX : originX;
        const cy = spotPower > 0.01 ? spotY : originY;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) * 0.85);
        const k = s.glow * s.opacity * 0.32 * Math.min(1, avg * 1.4);
        grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${k})`);
        grad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${k * 0.35})`);
        grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      const spotRadius = Math.min(width, height) * 0.38 + 30;
      const spotK = s.spotlight * spotPower;
      const twinkle = !reduce && s.speed > 0;
      const freq = (s.speed / 35) * 1.35;

      colors.forEach((color, ci) => {
        ctx.fillStyle = color;
        for (const p of pixels) {
          if (p.tint !== ci || p.presence <= 0.002) continue;
          let size = p.size;
          let alpha = 0.5 + p.presence * 0.38;
          if (twinkle) {
            const wave = Math.sin(p.phase + time * freq * p.rate);
            size *= 0.62 + 0.38 * wave;
            alpha += 0.12 * wave + (p.jitter > 0.92 ? 0.35 * Math.max(0, wave) : 0);
          }
          size *= reduce ? 1 : easeOutBack(p.presence);
          const flash = !reduce && p.presence < 1 && isActive ? Math.sin(p.presence * Math.PI) : 0;
          size *= 1 + flash * 0.9;
          alpha += flash * 0.6;
          if (spotK > 0.001) {
            const n = smoothstep(spotRadius, 0, Math.hypot(p.x - spotX, p.y - spotY));
            size *= 1 + spotK * n * n * 2.4;
            alpha += spotK * n * 0.45;
          }
          alpha = Math.min(1, alpha) * p.mask * s.opacity;
          if (alpha <= 0.004) continue;
          for (const pulse of pulses) {
            const band = (Math.hypot(p.x - pulse.x, p.y - pulse.y) - pulse.radius) / 26;
            const w = Math.exp(-band * band) * pulse.power;
            size *= 1 + w * 1.4;
            alpha = Math.min(1, alpha + w * 0.5);
          }
          if (size <= 0.05) continue;
          ctx.globalAlpha = alpha;
          ctx.fillRect(p.x - size * 0.5, p.y - size * 0.5, size, size);
        }
      });
      ctx.globalAlpha = 1;
      return sum;
    };

    const frame = (now: number) => {
      raf = 0;
      if (!alive) return;
      dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      time += dt;
      build();

      if (introAt >= 0 && time >= introAt) {
        introAt = -1;
        if (!isActive) {
          setActiveState(true);
          releaseAt = time + s.revealDuration / 1000 + 0.7;
        }
      }
      if (releaseAt >= 0 && time >= releaseAt && !hovering) {
        releaseAt = -1;
        setActiveState(false);
      }

      const want = hovering && !reduce ? 1 : 0;
      spotPower += (want - spotPower) * (1 - Math.exp(-(want ? 6 : 3) * dt));
      const stiffness = 120;
      const damping = 2 * Math.sqrt(stiffness) * 0.9;
      spotVX += (stiffness * (pointerX - spotX) - damping * spotVX) * dt;
      spotVY += (stiffness * (pointerY - spotY) - damping * spotVY) * dt;
      spotX += spotVX * dt;
      spotY += spotVY * dt;

      const pulseSpeed = maxDistance / Math.max(0.35, (s.revealDuration / 1000) * 0.9);
      pulses = pulses.filter((p) => {
        p.radius += pulseSpeed * dt;
        p.power = Math.max(0, 1 - p.radius / (maxDistance + 40));
        return p.power > 0;
      });

      const presence = draw();
      const settling =
        isActive ||
        introAt >= 0 ||
        presence > 0 ||
        pulses.length > 0 ||
        spotPower > 0.002 ||
        Math.abs(spotVX) + Math.abs(spotVY) > 0.5;
      if (settling && visible) raf = requestAnimationFrame(frame);
      else last = 0;
    };

    function wake() {
      if (!raf && alive && visible) raf = requestAnimationFrame(frame);
    }

    const local = (e: PointerEvent): [number, number] => {
      const r = container.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    const onEnter = (e: PointerEvent) => {
      const [x, y] = local(e);
      hovering = e.pointerType !== "touch";
      pointerX = x;
      pointerY = y;
      if (spotPower < 0.01) {
        spotX = x;
        spotY = y;
        spotVX = 0;
        spotVY = 0;
      }
      releaseAt = -1;
      introAt = -1;
      setActiveState(true, x, y);
      wake();
    };
    const onMove = (e: PointerEvent) => {
      [pointerX, pointerY] = local(e);
      wake();
    };
    const onLeave = (e: PointerEvent) => {
      hovering = false;
      if (e.pointerType === "touch") releaseAt = time + 1.2;
      else setActiveState(false);
      wake();
    };
    const onDown = (e: PointerEvent) => {
      const [x, y] = local(e);
      if (!isActive) setActiveState(true, x, y);
      if (!reduce) pulses.push({ x, y, radius: 0, power: 1 });
      wake();
    };

    container.addEventListener("pointerenter", onEnter);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("pointerdown", onDown);

    const ro = new ResizeObserver(() => {
      build();
      wake();
    });
    ro.observe(container);

    let introStarted = false;
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible && !introStarted && !reduce) {
        introStarted = true;
        build();
        introAt = time + s.introDelay / 1000;
      }
      if (visible) wake();
    });
    io.observe(container);

    engineRef.current = { setActive: (v) => setActiveState(v), isHovering: () => hovering };
    build();
    pointerX = spotX = originX = width / 2;
    pointerY = spotY = originY = height / 2;

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      container.removeEventListener("pointerenter", onEnter);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("pointerdown", onDown);
      engineRef.current = null;
    };
  }, []);

  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) engineRef.current?.setActive(true);
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    if (!engineRef.current?.isHovering()) engineRef.current?.setActive(false);
  };

  return (
    <div
      ref={containerRef}
      className={`pixel-card${className ? ` ${className}` : ""}`}
      data-active={active ? "" : undefined}
      style={style}
      onFocus={onFocus}
      onBlur={onBlur}
    >
      <canvas ref={canvasRef} className="pixel-card__canvas" aria-hidden="true" />
      {children}
    </div>
  );
}
