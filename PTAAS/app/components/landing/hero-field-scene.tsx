"use client";

/**
 * Campo de amostragem da superfície: grelha de pontos cuja altura é a
 * interferência de duas ondas lentas, uma linha de varredura que desce em
 * ciclos de 9s e marca a vermelho as células que "falham" depois de a linha
 * passar. O ponteiro só perturba o campo na proporção da sua velocidade.
 *
 * WebGL2 nativo (sem three no bundle do herói), um triângulo de ecrã inteiro,
 * DPR ≤ 2, rAF parado fora do viewport ou com a aba escondida, contexto
 * perdido/restaurado tratado, tudo libertado ao desmontar.
 */

import { useCallback, useEffect, useRef } from "react";
import { hexToRgb, useViewportActive, type DeviceTier } from "@/lib/device";

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_ptr;
uniform float u_pv;
uniform float u_dpr;
uniform vec3 u_ink;
uniform vec3 u_ember;
out vec4 o;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  vec2 frag = vec2(gl_FragCoord.x, u_res.y - gl_FragCoord.y);
  float cs = 14.0 * u_dpr;
  vec2 cell = floor(frag / cs);
  vec2 center = (cell + 0.5) * cs;
  vec2 grid = u_res / cs;
  float t = u_time;

  float h = sin(cell.x * 0.23 + t * 0.35) * cos(cell.y * 0.31 - t * 0.27)
          + 0.6 * sin((cell.x - cell.y) * 0.11 + t * 0.18);
  h = clamp(h * 0.4 + 0.5, 0.0, 1.0);

  float cycle = 9.0;
  float ph = mod(t, cycle) / cycle;
  float scanRow = ph * (grid.y + 6.0) - 3.0;
  float dy = cell.y - scanRow;
  float band = exp(-dy * dy / 3.0);
  float passed = smoothstep(0.0, 1.5, -dy) * (1.0 - smoothstep(0.85, 1.0, ph));
  float hot = step(0.972, hash(cell + floor(t / cycle) * 17.0)) * smoothstep(0.5, 0.85, h);
  float lit = clamp(hot * max(passed, band), 0.0, 1.0);

  vec2 dp = (center - u_ptr * u_res) / u_dpr;
  float push = exp(-dot(dp, dp) / 16200.0) * u_pv;

  float r = (0.85 + 0.55 * h * band + 1.3 * push + 1.1 * lit) * u_dpr;
  float d = length(frag - center);
  float dotm = 1.0 - smoothstep(r - 0.5 * u_dpr, r + 0.6 * u_dpr, d);
  float a = max(0.08 + 0.2 * h + 0.42 * band + 0.5 * push, lit * 0.95);

  float sy = (scanRow + 0.5) * cs;
  float line = (1.0 - smoothstep(0.0, u_dpr, abs(frag.y - sy))) * 0.18;

  float alpha = clamp(dotm * a, 0.0, 1.0);
  vec3 col = mix(u_ink, u_ember, lit);
  vec3 c = col * alpha + u_ink * line * (1.0 - alpha);
  o = vec4(c, alpha + line * (1.0 - alpha));
}`;

const UNIFORMS = ["u_res", "u_time", "u_ptr", "u_pv", "u_dpr", "u_ink", "u_ember"] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

function token(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name);
}

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    if (!gl.isContextLost()) console.error("[hero-field]", gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

export function HeroFieldScene({
  tier,
  onReady,
  onLost,
}: {
  tier: Exclude<DeviceTier, "static">;
  onReady: () => void;
  onLost: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const loop = useRef<{ start: () => void; stop: () => void } | null>(null);
  const active = useRef(false);

  const onActive = useCallback((on: boolean) => {
    active.current = on;
    if (on) loop.current?.start();
    else loop.current?.stop();
  }, []);
  useViewportActive(hostRef, onActive, "64px");

  const readyCb = useRef(onReady);
  const lostCb = useRef(onLost);
  readyCb.current = onReady;
  lostCb.current = onLost;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    // Canvas próprio por montagem: um contexto perdido por loseContext() não
    // volta ao mesmo elemento (remontagem do StrictMode, troca de tier).
    const canvas = document.createElement("canvas");
    canvas.className = "block size-full";
    host.appendChild(canvas);
    const full = tier === "full";
    const dprCap = full ? 2 : 1;
    const ink = hexToRgb(token("--color-alabaster-400"), [0.58, 0.545, 0.53]);
    const ember = hexToRgb(token("--color-ember"), [0.925, 0.184, 0.141]);

    let gl: WebGL2RenderingContext | null = null;
    let prog: WebGLProgram | null = null;
    let shaders: WebGLShader[] = [];
    let u = {} as Uniforms;
    let raf = 0;
    let last = 0;
    let time = 0;
    let dpr = 1;
    let readySent = false;
    const ptr = { x: 0.5, y: 0.5, v: 0, lx: 0, ly: 0, lt: 0 };

    const init = (): boolean => {
      gl = canvas.getContext("webgl2", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
      if (!gl) return false;
      const vs = compile(gl, gl.VERTEX_SHADER, VERT);
      const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) return false;
      shaders = [vs, fs];
      prog = gl.createProgram();
      if (!prog) return false;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
      gl.useProgram(prog);
      const g = gl;
      const pr = prog;
      u = Object.fromEntries(UNIFORMS.map((k) => [k, g.getUniformLocation(pr, k)])) as Uniforms;
      gl.uniform3f(u.u_ink, ink[0], ink[1], ink[2]);
      gl.uniform3f(u.u_ember, ember[0], ember[1], ember[2]);
      gl.clearColor(0, 0, 0, 0);
      resize();
      return true;
    };

    const resize = () => {
      if (!gl) return;
      dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
      if (!raf) draw();
    };

    const draw = () => {
      if (!gl || !prog || gl.isContextLost()) return;
      ptr.v *= 0.92;
      gl.uniform2f(u.u_res, canvas.width, canvas.height);
      gl.uniform1f(u.u_time, time);
      gl.uniform2f(u.u_ptr, ptr.x, ptr.y);
      gl.uniform1f(u.u_pv, Math.min(1, ptr.v / 2.5));
      gl.uniform1f(u.u_dpr, dpr);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!readySent) {
        readySent = true;
        readyCb.current();
      }
    };

    const frameStep = full ? 0 : 1000 / 30;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = last ? now - last : 16;
      if (dt < frameStep) return;
      last = now;
      time += Math.min(dt, 100) / 1000;
      draw();
    };

    const start = () => {
      if (raf || !gl || gl.isContextLost()) return;
      last = 0;
      raf = requestAnimationFrame(tick);
      if (full) window.addEventListener("pointermove", move, { passive: true });
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener("pointermove", move);
    };

    const move = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      if (r.width === 0) return;
      ptr.x = (e.clientX - r.left) / r.width;
      ptr.y = (e.clientY - r.top) / r.height;
      const dt = e.timeStamp - ptr.lt;
      if (ptr.lt > 0 && dt > 0) {
        const v = Math.hypot(e.clientX - ptr.lx, e.clientY - ptr.ly) / dt;
        ptr.v = Math.max(ptr.v, ptr.v * 0.6 + v * 0.4);
      }
      ptr.lx = e.clientX;
      ptr.ly = e.clientY;
      ptr.lt = e.timeStamp;
    };

    const lost = (e: Event) => {
      e.preventDefault();
      stop();
      readySent = false;
      lostCb.current();
    };
    const restored = () => {
      if (init() && active.current) start();
    };

    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    if (!init()) {
      lostCb.current();
    } else {
      loop.current = { start, stop };
      if (active.current) start();
      else draw();
    }

    return () => {
      loop.current = null;
      stop();
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      if (gl && !gl.isContextLost()) {
        for (const s of shaders) gl.deleteShader(s);
        if (prog) gl.deleteProgram(prog);
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
      canvas.remove();
      lostCb.current();
      gl = null;
      prog = null;
    };
  }, [tier]);

  return <div ref={hostRef} className="absolute inset-0" />;
}
