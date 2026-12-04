"use client";

/**
 * Sinais do dispositivo para motion e WebGL, seguros para SSR.
 *
 * O servidor não conhece media queries nem GPU: todos os snapshots de
 * servidor devolvem o caso mais conservador ("static", reduced=false para não
 * divergir do HTML de motion/react), e o cliente passa ao valor real depois
 * da hidratação via useSyncExternalStore. Nada aqui provoca re-render por
 * frame: ponteiro e visibilidade escrevem em refs e custom properties.
 */

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";

export type DeviceTier = "full" | "reduced" | "static";

/** software = sem GPU (SwiftShader/llvmpipe); integrated = vídeo integrado de PC/telefone. */
export type GpuClass = "software" | "integrated" | "capable";

export interface TierInput {
  reducedMotion: boolean;
  finePointer: boolean;
  cores: number;
  webgl2: boolean;
  /** Classe da GPU pelo renderer WebGL; ausente = capable. */
  gpu?: GpuClass;
  /** navigator.deviceMemory em GB; 0/ausente = desconhecido. */
  memory?: number;
  /** A página mediu frames lentos de verdade (amostra única após o load). */
  slow?: boolean;
}

/** Classificação pura, testável sem DOM. */
export function classifyTier({
  reducedMotion,
  finePointer,
  cores,
  webgl2,
  gpu = "capable",
  memory = 0,
  slow = false,
}: TierInput): DeviceTier {
  if (reducedMotion || !webgl2 || gpu === "software") return "static";
  // Frame lento não desliga a animação: reduz qualidade e mantém o movimento.
  if (slow) return "reduced";
  if (!finePointer || cores < 4 || (memory > 0 && memory <= 4) || gpu === "integrated") return "reduced";
  return "full";
}

/** Renderer WebGL → classe. Apple Silicon conta como capaz; Intel Arc também. */
export function classifyGpu(renderer: string): GpuClass {
  const r = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|lavapipe|basic render|software/.test(r)) return "software";
  if (/\bapple\b/.test(r) || /\barc\b/.test(r)) return "capable";
  if (/intel|vega|radeon\(tm\) graphics|radeon graphics|mali|adreno|powervr|videocore/.test(r)) return "integrated";
  return "capable";
}

/** Token de cor `#rrggbb` → RGB 0..1 para uniforms; qualquer outro formato cai no fallback. */
export function hexToRgb(
  hex: string,
  fallback: readonly [number, number, number],
): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return [fallback[0], fallback[1], fallback[2]];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mediaStore(query: string) {
  return {
    subscribe(cb: () => void): () => void {
      if (typeof window === "undefined" || !window.matchMedia) return () => {};
      const mql = window.matchMedia(query);
      mql.addEventListener("change", cb);
      return () => mql.removeEventListener("change", cb);
    },
    get(): boolean {
      return typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(query).matches;
    },
  };
}

const reducedStore = mediaStore("(prefers-reduced-motion: reduce)");
const lgStore = mediaStore("(min-width: 64rem)");

/** Breakpoint `lg` do Tailwind (64rem), ao vivo. SSR: false. */
export function useLgViewport(): boolean {
  return useSyncExternalStore(lgStore.subscribe, lgStore.get, serverFalse);
}
const fineStore = mediaStore("(hover: hover) and (pointer: fine)");
const serverFalse = (): boolean => false;

/** `prefers-reduced-motion: reduce`, ao vivo. SSR e 1.º render do cliente: false. */
export function useReducedMotionSafe(): boolean {
  return useSyncExternalStore(reducedStore.subscribe, reducedStore.get, serverFalse);
}

/** `(hover: hover) and (pointer: fine)`, ao vivo. SSR: false. */
export function useFinePointer(): boolean {
  return useSyncExternalStore(fineStore.subscribe, fineStore.get, serverFalse);
}

let glProbe: { webgl2: boolean; gpu: GpuClass } | null = null;
/** Sonda única por página (WebGL2 + renderer); o contexto de teste é libertado logo a seguir. */
function probeGL(): { webgl2: boolean; gpu: GpuClass } {
  if (glProbe) return glProbe;
  if (typeof document === "undefined") return { webgl2: false, gpu: "capable" };
  glProbe = { webgl2: false, gpu: "capable" };
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (gl) {
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
      glProbe = { webgl2: true, gpu: classifyGpu(renderer) };
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    // sem WebGL2: fica o padrão conservador
  }
  return glProbe;
}

export function probeWebGL2(): boolean {
  return probeGL().webgl2;
}

/*
 * Orçamento de frame medido: uma amostra de 2s (ou 90 frames) depois do load (a
 * hidratação e o boot já passaram). Mediana acima de 40ms (<25fps) marca a
 * página como lenta e os consumidores caem para "reduced": a animação
 * continua com menos qualidade. Guardado na sessão para a próxima navegação
 * já nascer leve.
 */
const SLOW_KEY = "pf-slow-frames";
// 40ms (25 fps): acima dos 33ms de um rAF limitado a 30 fps por economia de
// energia (Safari Low Power, Chrome Energy Saver), que não é máquina lenta.
const SLOW_MEDIAN_MS = 40;
const SAMPLE_MS = 2000;
let slow = false;
let sampling = false;
const slowListeners = new Set<() => void>();

function startFrameSample(): void {
  if (sampling || slow) return;
  sampling = true;
  const run = () => {
    const deltas: number[] = [];
    let prev = 0;
    let start = 0;
    // Aba escondida pausa o rAF: o salto ao voltar não é custo de frame.
    let hid = false;
    const onVis = () => {
      if (document.hidden) hid = true;
    };
    document.addEventListener("visibilitychange", onVis);
    const tick = (t: number) => {
      start ||= t;
      if (prev && !hid) deltas.push(t - prev);
      hid = false;
      prev = t;
      // Janela de 2s (máquina lenta dá poucos frames) ou 90 frames, o que vier
      // antes; mínimo de 6 frames, mas nunca além de 3 janelas.
      const elapsed = t - start;
      if (deltas.length < 90 && (elapsed < SAMPLE_MS || (deltas.length < 6 && elapsed < SAMPLE_MS * 3))) {
        requestAnimationFrame(tick);
        return;
      }
      document.removeEventListener("visibilitychange", onVis);
      deltas.sort((a, b) => a - b);
      if ((deltas[deltas.length >> 1] ?? 0) > SLOW_MEDIAN_MS) {
        slow = true;
        try {
          sessionStorage.setItem(SLOW_KEY, "1");
        } catch {
          // storage bloqueado: vale só para esta página
        }
        slowListeners.forEach((l) => l());
      }
    };
    requestAnimationFrame(tick);
  };
  const begin = () => setTimeout(run, 1500);
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
}

function subscribeSlow(cb: () => void): () => void {
  slowListeners.add(cb);
  startFrameSample();
  return () => slowListeners.delete(cb);
}
function slowClient(): boolean {
  if (!slow) {
    try {
      slow = sessionStorage.getItem(SLOW_KEY) === "1";
    } catch {
      // sem storage: depende da amostra
    }
  }
  return slow;
}

const noopSubscribe = (): (() => void) => () => {};
const webgl2Client = (): boolean => probeGL().webgl2;
const gpuClient = (): GpuClass => probeGL().gpu;
const gpuServer = (): GpuClass => "software";
const coresClient = (): number =>
  typeof navigator === "undefined" ? 0 : navigator.hardwareConcurrency || 4;
const coresServer = (): number => 0;
const memoryClient = (): number =>
  typeof navigator === "undefined" ? 0 : ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 0);
const memoryServer = (): number => 0;

/**
 * full = coreografia completa + WebGL; reduced = animação mantida com menos
 * qualidade (toque, poucos núcleos, ≤4GB, vídeo integrado ou frames lentos);
 * static = estado final (movimento reduzido, sem WebGL2 ou GPU por software).
 */
export function useDeviceTier(): DeviceTier {
  const reducedMotion = useReducedMotionSafe();
  const finePointer = useFinePointer();
  const webgl2 = useSyncExternalStore(noopSubscribe, webgl2Client, serverFalse);
  const gpu = useSyncExternalStore(noopSubscribe, gpuClient, gpuServer);
  const cores = useSyncExternalStore(noopSubscribe, coresClient, coresServer);
  const memory = useSyncExternalStore(noopSubscribe, memoryClient, memoryServer);
  const slowFrames = useSyncExternalStore(subscribeSlow, slowClient, serverFalse);
  return classifyTier({ reducedMotion, finePointer, cores, webgl2, gpu, memory, slow: slowFrames });
}

/**
 * Chama `onChange(active)` quando o elemento entra/sai do viewport ou a aba
 * muda de visibilidade. Sem estado React: quem consome liga/desliga o rAF.
 */
export function useViewportActive(
  ref: RefObject<Element | null>,
  onChange: (active: boolean) => void,
  rootMargin = "0px",
): void {
  const cb = useRef(onChange);
  cb.current = onChange;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let inView = false;
    let last: boolean | null = null;
    const emit = () => {
      const next = inView && !document.hidden;
      if (next !== last) {
        last = next;
        cb.current(next);
      }
    };
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) inView = e.isIntersecting;
        emit();
      },
      { rootMargin },
    );
    io.observe(el);
    document.addEventListener("visibilitychange", emit);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", emit);
      if (last) cb.current(false);
    };
  }, [ref, rootMargin]);
}

export interface PointerSample {
  /** Posição normalizada 0..1 dentro do elemento. */
  x: number;
  y: number;
  /** Velocidade suavizada em px/ms, 0..~3. */
  speed: number;
  /** O ponteiro está sobre o elemento. */
  inside: boolean;
}

/**
 * Escreve --px/--py (0..1), --pv (velocidade 0..1) e data-pointer="in|out"
 * no elemento, num único rAF por movimento. Inerte em ponteiro grosso ou
 * reduced-motion. `sample` é mutável e partilhável com um loop WebGL.
 */
export function usePointerField<T extends HTMLElement>(
  ref: RefObject<T | null>,
): RefObject<PointerSample> {
  const sample = useRef<PointerSample>({ x: 0.5, y: 0.5, speed: 0, inside: false });
  const fine = useFinePointer();
  const reduced = useReducedMotionSafe();

  useEffect(() => {
    const el = ref.current;
    if (!el || !fine || reduced) return;
    let raf = 0;
    let lastX = 0;
    let lastY = 0;
    let lastT = 0;
    const s = sample.current;

    const write = () => {
      raf = 0;
      el.style.setProperty("--px", s.x.toFixed(4));
      el.style.setProperty("--py", s.y.toFixed(4));
      el.style.setProperty("--pv", Math.min(1, s.speed / 3).toFixed(3));
    };
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      s.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      s.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      const dt = e.timeStamp - lastT;
      if (dt > 0 && lastT > 0) {
        const v = Math.hypot(e.clientX - lastX, e.clientY - lastY) / dt;
        s.speed = s.speed * 0.8 + v * 0.2;
      }
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = e.timeStamp;
      if (!raf) raf = requestAnimationFrame(write);
    };
    const enter = () => {
      s.inside = true;
      el.dataset.pointer = "in";
    };
    const leave = () => {
      s.inside = false;
      s.speed = 0;
      lastT = 0;
      el.dataset.pointer = "out";
      el.style.setProperty("--pv", "0");
    };

    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.style.removeProperty("--px");
      el.style.removeProperty("--py");
      el.style.removeProperty("--pv");
      delete el.dataset.pointer;
      s.inside = false;
      s.speed = 0;
    };
  }, [ref, fine, reduced]);

  return sample;
}
