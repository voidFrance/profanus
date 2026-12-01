"use client";

import "./engraving.css";
import { useEffect, useRef } from "react";
import {
  ATTACKS,
  CROWN,
  DESIGN_H,
  DESIGN_W,
  DETAILS,
  EYES,
  FACE_LIGHT,
  FACE_LIGHT_TONE,
  FOLDS,
  HALO,
  HALO_TEXT,
  MANTLE,
  PALM,
  REGIONS,
  SILHOUETTE,
  STOLE_HEX,
  STOLE_LEFT,
  STOLE_RIGHT,
} from "@/components/engraving/sentinel-geometry";

/**
 * Sentinela — gravura a nanquim gerada por código, com uma camada viva de
 * cibersegurança por cima.
 *
 * Camada estática (refeita só quando o tamanho muda):
 *   mapa de tons (regiões + dobras + luz) → desfoque → hachura de espessura
 *   variável em 3 direções (como gravura em metal) + contornos a tinta +
 *   coroa de arame farpado. As linhas são calculadas para a resolução real
 *   do ecrã: nítidas em qualquer tamanho.
 * Camada viva (rAF, só visível): auréola-radar com inscrição, ataques que
 * se partem na palma (403), olhos que acendem, brilho na coroa e bordado
 * hexadecimal a correr na estola. Clique/toque lança um ataque.
 */

export interface SentinelProps {
  className?: string;
  label?: string;
}

const TAU = Math.PI * 2;

/* ---------------- utilitários ---------------- */

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function token(styles: CSSStyleDeclaration, name: string, fallback: string) {
  return styles.getPropertyValue(name).trim() || fallback;
}

function quad(d: string): number[] {
  return (d.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
}

/** Caixa de desfoque separável num buffer Float32 (in-place via tmp). */
function boxBlur(src: Float32Array, tmp: Float32Array, w: number, h: number, r: number) {
  const norm = 1 / (r * 2 + 1);
  for (let y = 0; y < h; y++) {
    let acc = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) acc += src[row + Math.min(w - 1, Math.max(0, x))] as number;
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc * norm;
      const add = src[row + Math.min(w - 1, x + r + 1)] as number;
      const sub = src[row + Math.max(0, x - r)] as number;
      acc += add - sub;
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x] as number;
    for (let y = 0; y < h; y++) {
      src[y * w + x] = acc * norm;
      const add = tmp[Math.min(h - 1, y + r + 1) * w + x] as number;
      const sub = tmp[Math.max(0, y - r) * w + x] as number;
      acc += add - sub;
    }
  }
}

/* ---------------- coroa ---------------- */

function crownPoint(theta: number, out: { x: number; y: number; nx: number; ny: number }) {
  const c = Math.cos(CROWN.rot);
  const s = Math.sin(CROWN.rot);
  const ex = CROWN.rx * Math.cos(theta);
  const ey = CROWN.ry * Math.sin(theta);
  out.x = CROWN.cx + ex * c - ey * s;
  out.y = CROWN.cy + ex * s + ey * c;
  // normal da elipse (para fora), rodada
  let nx = Math.cos(theta) / CROWN.rx;
  let ny = Math.sin(theta) / CROWN.ry;
  const l = Math.hypot(nx, ny) || 1;
  nx /= l;
  ny /= l;
  out.nx = nx * c - ny * s;
  out.ny = nx * s + ny * c;
}

/* ---------------- componente ---------------- */

export function Sentinel({
  className = "",
  label = "Gravura a nanquim de uma sentinela encapuzada com coroa de arame farpado e a palma erguida; ataques cibernéticos se partem contra a palma.",
}: SentinelProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const staticRef = useRef<HTMLCanvasElement | null>(null);
  const liveRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const stat = staticRef.current;
    const live = liveRef.current;
    if (!wrap || !stat || !live) return;
    const sctx = stat.getContext("2d");
    const lctx = live.getContext("2d");
    if (!sctx || !lctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const styles = getComputedStyle(document.documentElement);
    const PAPER = token(styles, "--color-paper-100", "#f2f0e8");
    const PAPER_2 = token(styles, "--color-paper-200", "#e5e2d7");
    const INK = token(styles, "--color-paper-ink", "#09090b");
    const EMBER = token(styles, "--color-ember", "#e0241f");
    const EMBER_HOT = token(styles, "--color-ember-hot", "#ff7a45");
    const BLOOD = token(styles, "--color-blood", "#b41612");
    const mono = getComputedStyle(live).fontFamily || "ui-monospace, monospace";

    const silhouette = new Path2D();
    for (const d of SILHOUETTE) silhouette.addPath(new Path2D(d));
    const stoleL = new Path2D(STOLE_LEFT);
    const stoleR = new Path2D(STOLE_RIGHT);
    const qL = quad(STOLE_LEFT);
    const qR = quad(STOLE_RIGHT);

    let W = 0;
    let H = 0;
    let dpr = 1;
    let s = 1;
    let ox = 0;
    let oy = 0;
    const halo = document.createElement("canvas");
    const hctx = halo.getContext("2d");

    /* ============ camada estática: a gravura ============ */

    function build() {
      const rect = wrap!.getBoundingClientRect();
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
      W = Math.max(1, Math.round(rect.width * dpr));
      H = Math.max(1, Math.round(rect.height * dpr));
      s = Math.min(W / DESIGN_W, H / DESIGN_H);
      ox = (W - DESIGN_W * s) / 2;
      oy = (H - DESIGN_H * s) / 2;
      for (const c of [stat!, live!, halo]) {
        c.width = W;
        c.height = H;
      }
      const g = sctx!;
      const rand = mulberry32(7);

      // ---- papel: cor + grão + fibras ----
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = PAPER;
      g.fillRect(0, 0, W, H);
      const grainCount = Math.round((W * H) / 90);
      g.fillStyle = INK;
      for (let i = 0; i < grainCount; i++) {
        g.globalAlpha = 0.03 + rand() * 0.05;
        g.fillRect(rand() * W, rand() * H, dpr * (0.6 + rand()), dpr * (0.6 + rand()));
      }
      g.strokeStyle = PAPER_2;
      g.lineWidth = dpr;
      for (let i = 0; i < 160; i++) {
        const x = rand() * W;
        const y = rand() * H;
        const a = rand() * TAU;
        const l = (8 + rand() * 26) * dpr;
        g.globalAlpha = 0.5;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rand() * 4, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
      g.globalAlpha = 1;

      // ---- mapa de tons (300 × 400) ----
      const TW = 300;
      const TH = 400;
      const tc = document.createElement("canvas");
      tc.width = TW;
      tc.height = TH;
      const t = tc.getContext("2d", { willReadFrequently: true });
      if (!t) return;
      t.fillStyle = "#000";
      t.fillRect(0, 0, TW, TH);
      t.setTransform(0.5, 0, 0, 0.5, 0, 0);
      const grey = (v: number) => {
        const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
        return `rgb(${c},${c},${c})`;
      };
      REGIONS.forEach((reg, i) => {
        t.fillStyle = grey(reg.tone);
        t.fill(new Path2D(reg.d));
        if (i === 0) {
          // luz da esquerda: o manto escurece para a direita
          t.save();
          t.clip(new Path2D(MANTLE));
          t.globalCompositeOperation = "lighter";
          const lg = t.createLinearGradient(100, 0, 580, 0);
          lg.addColorStop(0, "rgb(0,0,0)");
          lg.addColorStop(1, "rgb(96,96,96)");
          t.fillStyle = lg;
          t.fillRect(0, 0, DESIGN_W, DESIGN_H);
          // sombra projetada pelo capuz sobre os ombros
          const rg = t.createRadialGradient(392, 380, 20, 392, 380, 170);
          rg.addColorStop(0, "rgb(60,60,60)");
          rg.addColorStop(1, "rgb(0,0,0)");
          t.fillStyle = rg;
          t.fillRect(0, 0, DESIGN_W, DESIGN_H);
          t.restore();
        }
      });
      t.fillStyle = grey(FACE_LIGHT_TONE);
      for (const d of FACE_LIGHT) t.fill(new Path2D(d));
      t.globalCompositeOperation = "lighter";
      t.lineCap = "round";
      for (const f of FOLDS) {
        t.strokeStyle = grey(f.depth);
        t.lineWidth = f.width;
        t.stroke(new Path2D(f.d));
      }
      t.globalCompositeOperation = "source-over";
      const img = t.getImageData(0, 0, TW, TH).data;
      const tone = new Float32Array(TW * TH);
      for (let i = 0; i < tone.length; i++) tone[i] = (img[i * 4] as number) / 255;
      const tmp = new Float32Array(TW * TH);
      boxBlur(tone, tmp, TW, TH, 3);
      boxBlur(tone, tmp, TW, TH, 2);

      const dark = (x: number, y: number) => {
        const u = ((x - ox) / s) * 0.5;
        const v = ((y - oy) / s) * 0.5;
        if (u < 0 || v < 0 || u >= TW - 1 || v >= TH - 1) return 0;
        const x0 = u | 0;
        const y0 = v | 0;
        const fx = u - x0;
        const fy = v - y0;
        const i = y0 * TW + x0;
        const a = tone[i] as number;
        const b = tone[i + 1] as number;
        const c = tone[i + TW] as number;
        const d = tone[i + TW + 1] as number;
        return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
      };

      // ---- hachura (dentro da silhueta) ----
      g.save();
      g.setTransform(s, 0, 0, s, ox, oy);
      g.clip(silhouette);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = INK;
      g.globalAlpha = 0.94;

      const LAYERS = [
        // gama > 1: tons claros dão linhas finíssimas ou papel limpo (luz)
        { a: 1.66, sp: 3.4, T: 0.08, mw: 0.64, gm: 1.3 },
        { a: 0.62, sp: 3.8, T: 0.42, mw: 0.58, gm: 1.1 },
        { a: 2.45, sp: 4.2, T: 0.7, mw: 0.64, gm: 1 },
      ];
      const D = Math.hypot(W, H) / 2;
      const step = Math.max(1.2, 1.5 * s);
      const maxPts = Math.ceil((2 * D) / step) + 4;
      const up = new Float32Array(maxPts * 2);
      const lo = new Float32Array(maxPts * 2);
      const cx = W / 2;
      const cy = H / 2;
      const minW = 0.45 * dpr;

      for (const L of LAYERS) {
        const ux = Math.cos(L.a);
        const uy = Math.sin(L.a);
        const nx = -uy;
        const ny = ux;
        const sp = L.sp * s;
        g.beginPath();
        let li = 0;
        for (let o = -D; o <= D; o += sp, li++) {
          let n = 0;
          const flush = () => {
            if (n >= 2) {
              g.moveTo(up[0] as number, up[1] as number);
              for (let k = 1; k < n; k++) g.lineTo(up[k * 2] as number, up[k * 2 + 1] as number);
              for (let k = n - 1; k >= 0; k--) g.lineTo(lo[k * 2] as number, lo[k * 2 + 1] as number);
              g.closePath();
            }
            n = 0;
          };
          const bx = cx + nx * o;
          const by = cy + ny * o;
          for (let tt = -D; tt <= D; tt += step) {
            const x = bx + ux * tt;
            const y = by + uy * tt;
            if (x < -4 || y < -4 || x > W + 4 || y > H + 4) {
              flush();
              continue;
            }
            const d = dark(x, y);
            const w = d > L.T ? L.mw * sp * Math.pow((d - L.T) / (1 - L.T), L.gm) : 0;
            if (w < minW) {
              flush();
              continue;
            }
            const td = tt / s;
            const wob = (Math.sin(td * 0.09 + li * 1.3) * 0.32 + Math.sin(td * 0.027 + li * 0.71) * 0.55) * s;
            const px = x + nx * wob;
            const py = y + ny * wob;
            up[n * 2] = px + (nx * w) / 2;
            up[n * 2 + 1] = py + (ny * w) / 2;
            lo[n * 2] = px - (nx * w) / 2;
            lo[n * 2 + 1] = py - (ny * w) / 2;
            n++;
          }
          flush();
        }
        g.fill();
      }
      g.restore();

      // ---- contornos e detalhes a tinta ----
      g.save();
      g.setTransform(s, 0, 0, s, ox, oy);
      g.strokeStyle = INK;
      g.lineJoin = "round";
      g.lineCap = "round";
      for (const reg of REGIONS) {
        if (!reg.outline) continue;
        const p = new Path2D(reg.d);
        g.globalAlpha = 0.95;
        g.lineWidth = 1.5;
        g.stroke(p);
        g.globalAlpha = 0.4;
        g.lineWidth = 0.7;
        g.translate(0.8, 0.5);
        g.stroke(p);
        g.translate(-0.8, -0.5);
      }
      g.globalAlpha = 0.85;
      g.lineWidth = 0.9;
      for (const d of DETAILS) g.stroke(new Path2D(d));

      // ---- coroa de arame farpado ----
      const pt = { x: 0, y: 0, nx: 0, ny: 0 };
      for (let strand = 0; strand < 3; strand++) {
        for (let half = 0; half < 2; half++) {
          // half 0 = trás (sinθ<0), 1 = frente
          g.globalAlpha = half === 0 ? 0.6 : 1;
          g.lineWidth = half === 0 ? 1.2 : 2.1;
          g.beginPath();
          let started = false;
          for (let th = 0; th <= TAU + 0.001; th += 0.02) {
            const front = Math.sin(th) > 0;
            if ((half === 1) !== front) {
              started = false;
              continue;
            }
            crownPoint(th, pt);
            const off = Math.sin(th * 15 + (strand * TAU) / 3) * 4.2;
            const x = pt.x + pt.nx * off;
            const y = pt.y + pt.ny * off - Math.cos(th * 15 + (strand * TAU) / 3) * 2;
            if (!started) {
              g.moveTo(x, y);
              started = true;
            } else g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      const r2 = mulberry32(11);
      for (let th = 0; th < TAU; th += 0.27 + r2() * 0.12) {
        crownPoint(th, pt);
        const front = Math.sin(th) > 0;
        g.globalAlpha = front ? 0.95 : 0.5;
        g.lineWidth = front ? 1.6 : 0.9;
        const tilt = (r2() - 0.5) * 1.1;
        const ca = Math.cos(tilt);
        const sa = Math.sin(tilt);
        const dx = pt.nx * ca - pt.ny * sa;
        const dy = pt.nx * sa + pt.ny * ca;
        const len = 10 + r2() * 12;
        g.beginPath();
        g.moveTo(pt.x + dx * 2, pt.y + dy * 2);
        g.lineTo(pt.x + dx * len, pt.y + dy * len);
        g.stroke();
        if (r2() < 0.45) {
          // farpa em X
          g.beginPath();
          g.moveTo(pt.x - 3, pt.y - 3);
          g.lineTo(pt.x + 3, pt.y + 3);
          g.moveTo(pt.x + 3, pt.y - 3);
          g.lineTo(pt.x - 3, pt.y + 3);
          g.stroke();
        }
      }
      g.restore();

      // ---- máscara para esconder a auréola atrás da figura ----
      if (hctx) {
        hctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }

    /* ============ camada viva ============ */

    interface Packet {
      x: number;
      y: number;
      vx: number;
      vy: number;
      label: string;
      age: number;
      trail: Float32Array;
      tn: number;
    }
    interface Spark {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
    }
    interface Impact {
      ang: number;
      age: number;
    }
    interface Tag {
      x: number;
      y: number;
      age: number;
    }

    const packets: Packet[] = [];
    const sparks: Spark[] = [];
    const impacts: Impact[] = [];
    const tags: Tag[] = [];
    const rnd = mulberry32(42);
    let attackIdx = 0;
    let nextSpawn = 1.2;
    let eyeGlow = 0;
    let time = 0;

    function spawn(fromX?: number, fromY?: number) {
      let x: number;
      let y: number;
      if (fromX !== undefined && fromY !== undefined) {
        x = fromX;
        y = fromY;
      } else if (rnd() < 0.7) {
        x = -12;
        y = 40 + rnd() * 470;
      } else {
        x = rnd() * 260;
        y = -12;
      }
      const dx = PALM.x - x;
      const dy = PALM.y - y;
      const l = Math.hypot(dx, dy) || 1;
      const speed = 120 + rnd() * 70;
      packets.push({
        x,
        y,
        vx: (dx / l) * speed,
        vy: (dy / l) * speed,
        label: ATTACKS[attackIdx++ % ATTACKS.length] ?? "",
        age: 0,
        trail: new Float32Array(24),
        tn: 0,
      });
    }

    function step(dt: number) {
      time += dt;
      nextSpawn -= dt;
      if (nextSpawn <= 0 && packets.length < 4) {
        spawn();
        nextSpawn = 1.4 + rnd() * 1.3;
      }
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i] as Packet;
        p.age += dt;
        // curva ligeira: os ataques não vêm em linha reta
        const wob = Math.sin(p.age * 3.1 + i) * 18;
        const l = Math.hypot(p.vx, p.vy) || 1;
        p.x += p.vx * dt + (-p.vy / l) * wob * dt;
        p.y += p.vy * dt + (p.vx / l) * wob * dt;
        // rasto: anel de 12 pontos
        p.trail.copyWithin(2, 0, 22);
        p.trail[0] = p.x;
        p.trail[1] = p.y;
        p.tn = Math.min(12, p.tn + 1);
        const dx = p.x - PALM.x;
        const dy = p.y - PALM.y;
        if (Math.hypot(dx, dy) < 62) {
          const ang = Math.atan2(dy, dx);
          impacts.push({ ang, age: 0 });
          tags.push({ x: p.x, y: p.y - 6, age: 0 });
          for (let k = 0; k < 9; k++) {
            const a = ang + (rnd() - 0.5) * 1.8;
            const sp = 60 + rnd() * 140;
            sparks.push({ x: p.x, y: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.5 + rnd() * 0.4 });
          }
          eyeGlow = 1;
          packets.splice(i, 1);
        } else if (p.age > 8) packets.splice(i, 1);
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const k = sparks[i] as Spark;
        k.life -= dt;
        k.x += k.vx * dt;
        k.y += k.vy * dt;
        k.vx *= 0.93;
        k.vy = k.vy * 0.93 + 40 * dt;
        if (k.life <= 0) sparks.splice(i, 1);
      }
      for (let i = impacts.length - 1; i >= 0; i--) {
        const m = impacts[i] as Impact;
        m.age += dt;
        if (m.age > 1) impacts.splice(i, 1);
      }
      for (let i = tags.length - 1; i >= 0; i--) {
        const tg = tags[i] as Tag;
        tg.age += dt;
        if (tg.age > 1.6) tags.splice(i, 1);
      }
      eyeGlow *= Math.exp(-dt * 1.8);
    }

    function drawHalo() {
      if (!hctx) return;
      const h = hctx;
      h.setTransform(1, 0, 0, 1, 0, 0);
      h.clearRect(0, 0, W, H);
      h.setTransform(s, 0, 0, s, ox, oy);
      const { cx, cy, r } = HALO;
      // varrimento de radar (fatias com alfa decrescente)
      const sweep = time * 0.8;
      for (let k = 0; k < 10; k++) {
        h.globalAlpha = 0.16 * (1 - k / 10);
        h.fillStyle = EMBER;
        h.beginPath();
        h.moveTo(cx, cy);
        h.arc(cx, cy, r + 12, sweep - (k + 1) * 0.07, sweep - k * 0.07);
        h.closePath();
        h.fill();
      }
      h.globalAlpha = 0.6;
      h.strokeStyle = INK;
      h.lineWidth = 0.8;
      h.beginPath();
      h.arc(cx, cy, r, 0, TAU);
      h.moveTo(cx + r + 8, cy);
      h.arc(cx, cy, r + 8, 0, TAU);
      h.stroke();
      // marcas de grau
      const rot = time * 0.05;
      h.beginPath();
      for (let k = 0; k < 96; k++) {
        const a = rot + (k / 96) * TAU;
        const long = k % 8 === 0;
        const r0 = r + 11;
        const r1 = r + (long ? 21 : 16);
        h.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        h.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      }
      h.stroke();
      // inscrição circular
      h.globalAlpha = 0.78;
      h.fillStyle = INK;
      h.font = `500 9.5px ${mono}`;
      h.textAlign = "center";
      h.textBaseline = "middle";
      const txt = HALO_TEXT;
      const rr = r + 32;
      const per = TAU / txt.length;
      const rot2 = -time * 0.07;
      for (let i = 0; i < txt.length; i++) {
        const a = rot2 + i * per;
        h.save();
        h.translate(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
        h.rotate(a + Math.PI / 2);
        h.fillText(txt.charAt(i), 0, 0);
        h.restore();
      }
      // a figura tapa a auréola
      h.globalAlpha = 1;
      h.globalCompositeOperation = "destination-out";
      h.fill(silhouette);
      h.globalCompositeOperation = "source-over";
    }

    function drawStole(path: Path2D, q: number[], phase: number) {
      const g = lctx!;
      g.save();
      g.clip(path);
      // pano claro do bordado
      g.globalAlpha = 0.84;
      g.fillStyle = PAPER;
      g.fill(path);
      // centro da faixa (topo → base)
      const tx = ((q[0] as number) + (q[2] as number)) / 2;
      const ty = ((q[1] as number) + (q[3] as number)) / 2;
      const bx = ((q[4] as number) + (q[6] as number)) / 2;
      const by = ((q[5] as number) + (q[7] as number)) / 2;
      const len = Math.hypot(bx - tx, by - ty);
      // bordas interiores
      g.globalAlpha = 0.85;
      g.strokeStyle = INK;
      g.lineWidth = 0.8;
      const wTop = Math.hypot((q[2] as number) - (q[0] as number), (q[3] as number) - (q[1] as number));
      const ins = wTop * 0.36;
      const ax = -(by - ty) / len;
      const ay = (bx - tx) / len;
      g.beginPath();
      g.moveTo(tx - ax * ins, ty - ay * ins);
      g.lineTo(bx - ax * ins, by - ay * ins);
      g.moveTo(tx + ax * ins, ty + ay * ins);
      g.lineTo(bx + ax * ins, by + ay * ins);
      g.stroke();
      // bordado hexadecimal a correr
      g.font = `600 8.5px ${mono}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      const stepY = 11;
      const scroll = (time * 9 + phase) % stepY;
      const scanAt = ((time * 70 + phase * 8) % (len + 160)) - 80;
      const chars = STOLE_HEX.replace(/ /g, "");
      for (let d = -stepY + scroll, i = 0; d < len + stepY; d += stepY, i++) {
        const f = d / len;
        const x = tx + (bx - tx) * f;
        const y = ty + (by - ty) * f;
        const k = (i + Math.floor((time * 9 + phase) / stepY)) % chars.length;
        const near = Math.abs(d - scanAt) < 14;
        g.globalAlpha = near ? 1 : 0.72;
        g.fillStyle = near ? EMBER : INK;
        g.fillText(chars.charAt(k) + chars.charAt((k + 1) % chars.length), x, y);
      }
      g.restore();
    }

    function drawLive() {
      const g = lctx!;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, W, H);
      drawHalo();
      g.globalAlpha = 1;
      g.drawImage(halo, 0, 0);

      g.setTransform(s, 0, 0, s, ox, oy);
      g.lineCap = "round";
      g.lineJoin = "round";

      drawStole(stoleL, qL, 0);
      drawStole(stoleR, qR, 37);

      // ala de proteção da palma: arcos tracejados a girar
      const flash = impacts.length ? Math.max(0, 1 - (impacts[impacts.length - 1] as Impact).age * 2) : 0;
      for (let k = 0; k < 3; k++) {
        const r = 38 + k * 12;
        g.globalAlpha = 0.32 + flash * 0.5;
        g.strokeStyle = flash > 0.05 ? EMBER : INK;
        g.lineWidth = 0.9;
        g.setLineDash([3 + k, 5 + k * 2]);
        g.lineDashOffset = (k % 2 ? 1 : -1) * time * 14;
        g.beginPath();
        g.arc(PALM.x, PALM.y, r, Math.PI * 0.55, Math.PI * 1.95);
        g.stroke();
      }
      g.setLineDash([]);

      // impactos: anéis que se abrem na direção do ataque
      for (const m of impacts) {
        const a = 1 - m.age;
        for (let k = 0; k < 3; k++) {
          const rad = 40 + m.age * 120 + k * 9;
          g.globalAlpha = a * (0.9 - k * 0.25);
          g.strokeStyle = k === 0 ? EMBER_HOT : k === 1 ? EMBER : INK;
          g.lineWidth = 1.8 - k * 0.5;
          g.beginPath();
          g.arc(PALM.x, PALM.y, rad, m.ang - 0.85, m.ang + 0.85);
          g.stroke();
        }
      }

      // ataques
      g.font = `500 9px ${mono}`;
      g.textAlign = "left";
      g.textBaseline = "middle";
      for (const p of packets) {
        g.strokeStyle = EMBER;
        for (let k = 1; k < p.tn; k++) {
          g.globalAlpha = (1 - k / p.tn) * 0.9;
          g.lineWidth = 1.6 * (1 - k / p.tn) + 0.3;
          g.beginPath();
          g.moveTo(p.trail[(k - 1) * 2] as number, p.trail[(k - 1) * 2 + 1] as number);
          g.lineTo(p.trail[k * 2] as number, p.trail[k * 2 + 1] as number);
          g.stroke();
        }
        g.globalAlpha = 1;
        g.fillStyle = BLOOD;
        g.beginPath();
        g.arc(p.x, p.y, 2.4, 0, TAU);
        g.fill();
        g.globalAlpha = Math.min(1, p.age * 3) * 0.85;
        g.fillStyle = INK;
        g.fillText(p.label, p.x + 7, p.y - 9);
      }

      // faíscas
      g.strokeStyle = EMBER_HOT;
      for (const k of sparks) {
        g.globalAlpha = Math.max(0, k.life * 1.6);
        g.lineWidth = 1.1;
        g.beginPath();
        g.moveTo(k.x, k.y);
        g.lineTo(k.x - k.vx * 0.03, k.y - k.vy * 0.03);
        g.stroke();
      }

      // 403
      g.font = `700 10px ${mono}`;
      g.textAlign = "center";
      for (const tg of tags) {
        g.globalAlpha = Math.max(0, 1 - tg.age / 1.6);
        g.fillStyle = EMBER;
        g.fillText("403 · BLOQUEADO", tg.x - 30, tg.y - tg.age * 26);
      }

      // olhos que acendem
      if (eyeGlow > 0.02) {
        for (const [ex, ey] of EYES) {
          g.globalAlpha = eyeGlow * 0.35;
          g.strokeStyle = EMBER_HOT;
          g.lineWidth = 5;
          g.beginPath();
          g.moveTo(ex - 9, ey);
          g.quadraticCurveTo(ex, ey + 3, ex + 9, ey - 1);
          g.stroke();
          g.globalAlpha = eyeGlow;
          g.strokeStyle = EMBER;
          g.lineWidth = 1.6;
          g.stroke();
        }
      }

      // brilho a percorrer o arame da coroa (só a frente)
      const pt = { x: 0, y: 0, nx: 0, ny: 0 };
      const head = (time * 0.9) % TAU;
      for (let k = 0; k < 8; k++) {
        const th = head - k * 0.05;
        if (Math.sin(th) <= 0.05) continue;
        crownPoint(th, pt);
        const off = Math.sin(th * 15) * 3.4;
        g.globalAlpha = (1 - k / 8) * 0.95;
        g.fillStyle = k === 0 ? EMBER_HOT : EMBER;
        g.beginPath();
        g.arc(pt.x + pt.nx * off, pt.y + pt.ny * off, k === 0 ? 2.4 : 1.6, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    /* ============ ciclo de vida ============ */

    let raf = 0;
    let last = 0;
    let running = false;
    let visible = true;

    function frame(now: number) {
      if (!running) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      step(dt);
      drawLive();
      raf = requestAnimationFrame(frame);
    }
    function start() {
      if (running || reduced || !visible || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }
    function stop() {
      running = false;
      cancelAnimationFrame(raf);
    }

    build();
    drawLive();
    wrap.dataset.ready = "true";
    if (!reduced) start();

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        build();
        drawLive();
      }, 120);
    });
    ro.observe(wrap);

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? true;
        if (visible) {
          wrap.dataset.inview = "true";
          start();
        } else stop();
      },
      { rootMargin: "60px" },
    );
    io.observe(wrap);

    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);

    const onDown = (ev: PointerEvent) => {
      if (reduced) return;
      const rect = wrap.getBoundingClientRect();
      const x = ((ev.clientX - rect.left) * dpr - ox) / s;
      const y = ((ev.clientY - rect.top) * dpr - oy) / s;
      spawn(x, y);
    };
    wrap.addEventListener("pointerdown", onDown);

    void document.fonts?.ready.then(() => drawLive());

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      window.clearTimeout(resizeTimer);
      document.removeEventListener("visibilitychange", onVis);
      wrap.removeEventListener("pointerdown", onDown);
    };
  }, []);

  return (
    <div ref={wrapRef} className={`sentinel relative ${className}`} data-ready="false" data-inview="false">
      <canvas ref={staticRef} aria-hidden="true" className="sentinel-static absolute inset-0 h-full w-full" />
      <canvas ref={liveRef} aria-hidden="true" className="absolute inset-0 h-full w-full font-mono" />
      <p className="sr-only">{label}</p>
    </div>
  );
}
