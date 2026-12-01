"use client";

import { useState } from "react";
import { motion, useMotionValueEvent, useTransform, type MotionValue } from "motion/react";
import { AnimatedIcon, type AnimatedIconName } from "@/components/ui/animated-icon";

/**
 * Diagrama vetorial de "Como funciona": posse (TXT) → superfície (rotas) →
 * prova (.md com hash). É o fallback da cena WebGL e a versão sem WebGL.
 */
const DOMAIN = { x: 30, y: 250, w: 172, label: "loja.exemplo.com.br" };
const TXT = { x: 30, y: 92, w: 172, label: "_profanus TXT" };
const ROUTES = [
  { y: 70, label: "GET /v1/tenants/{id}/ledger", hit: true },
  { y: 175, label: "POST /v1/pix/debit", hit: true },
  { y: 325, label: "POST /api/session/exchange", hit: false },
  { y: 430, label: "GET /busca?q=", hit: false },
] as const;
const ROUTE_X = 240;
const ROUTE_W = 232;
const PROOF = { x: 508, y: 200, w: 120, h: 112 };

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Progresso local [0..1] de um intervalo do scroll. */
function useSpan(p: MotionValue<number>, from: number, to: number) {
  return useTransform(p, (v) => clamp01((v - from) / (to - from)));
}

function routePath(y: number) {
  const sx = DOMAIN.x + DOMAIN.w;
  const sy = DOMAIN.y + 17;
  return `M ${sx} ${sy} C ${sx + 40} ${sy}, ${ROUTE_X - 40} ${y + 17}, ${ROUTE_X} ${y + 17}`;
}

function proofPath(y: number) {
  const sx = ROUTE_X + ROUTE_W;
  const sy = y + 17;
  const ex = PROOF.x;
  const ey = PROOF.y + PROOF.h / 2;
  return `M ${sx} ${sy} C ${sx + 30} ${sy}, ${ex - 30} ${ey}, ${ex} ${ey}`;
}

function Node({
  x,
  y,
  w,
  label,
  reveal,
  tone = "base",
  icon,
}: {
  icon?: AnimatedIconName;
  x: number;
  y: number;
  w: number;
  label: string;
  reveal: MotionValue<number>;
  tone?: "base" | "hit" | "muted";
}) {
  const stroke =
    tone === "hit"
      ? "var(--color-ember)"
      : tone === "muted"
        ? "var(--color-border-hairline)"
        : "var(--color-border-strong)";
  return (
    <motion.g style={{ opacity: reveal }}>
      <rect x={x} y={y} width={w} height={34} fill="var(--color-surface-elevated)" stroke={stroke} strokeWidth={1} />
      {icon ? (
        <AnimatedIcon
          name={icon}
          x={x + 9}
          y={y + 9}
          size={16}
          className={tone === "hit" ? "text-ember-hot" : tone === "muted" ? "text-alabaster-400" : "text-alabaster-300"}
        />
      ) : null}
      <text
        x={x + (icon ? 32 : 12)}
        y={y + 21.5}
        fill={tone === "muted" ? "var(--color-alabaster-400)" : "var(--color-alabaster-100)"}
        style={{ font: "500 11px var(--font-mono)" }}
      >
        {label}
      </text>
    </motion.g>
  );
}

export function ProofDiagramSvg({ p, reduced }: { p: MotionValue<number>; reduced: boolean }) {
  // intervalos de scroll de cada etapa do desenho
  const txtLine = useSpan(p, 0.04, 0.2);
  const txtNode = useSpan(p, 0.14, 0.24);
  const check = useSpan(p, 0.22, 0.3);
  const routes = [useSpan(p, 0.36, 0.5), useSpan(p, 0.4, 0.54), useSpan(p, 0.44, 0.58), useSpan(p, 0.48, 0.62)];
  const routeNodes = [useSpan(p, 0.46, 0.52), useSpan(p, 0.5, 0.56), useSpan(p, 0.54, 0.6), useSpan(p, 0.58, 0.64)];
  const converge = useSpan(p, 0.7, 0.84);
  const proof = useSpan(p, 0.8, 0.9);
  const one = useTransform(p, () => 1);
  const pick = (v: MotionValue<number>) => (reduced ? one : v);

  const [beams, setBeams] = useState(reduced);
  const [sealed, setSealed] = useState(reduced);
  useMotionValueEvent(p, "change", (v) => {
    if (reduced) return;
    const b = v > 0.6;
    const s = v > 0.88;
    setBeams((prev) => (prev === b ? prev : b));
    setSealed((prev) => (prev === s ? prev : s));
  });

  const txtX = TXT.x + TXT.w / 2;
  return (
    <svg
      viewBox="0 0 640 500"
      role="img"
      aria-label="Diagrama: o domínio prova a posse por registro TXT, as rotas são testadas e as duas com achado convergem num relatório .md selado por hash."
      className="h-auto w-full"
    >
      {/* grelha de pontos: o "papel" do diagrama */}
      <defs>
        <pattern id="hiw-dots" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.8" fill="var(--color-void-700)" />
        </pattern>
      </defs>
      <rect width="640" height="500" fill="url(#hiw-dots)" />

      {/* 1. posse: domínio ↔ TXT */}
      <motion.path
        d={`M ${txtX} ${DOMAIN.y} L ${txtX} ${TXT.y + 34}`}
        fill="none"
        stroke="var(--color-ember)"
        strokeWidth={1.5}
        style={{ pathLength: pick(txtLine) }}
      />
      <Node {...TXT} reveal={pick(txtNode)} tone="hit" icon="key" />
      <motion.g style={{ opacity: pick(check) }}>
        <circle cx={TXT.x + TXT.w - 16} cy={TXT.y + 17} r={8} fill="var(--color-state-verified)" />
        <motion.path
          d={`M ${TXT.x + TXT.w - 20} ${TXT.y + 17} l 3 3 l 5.5 -6`}
          fill="none"
          stroke="var(--color-surface-base)"
          strokeWidth={1.8}
          strokeLinecap="square"
          strokeLinejoin="miter"
          style={{ pathLength: pick(check) }}
        />
      </motion.g>
      <Node {...DOMAIN} reveal={one} icon="globe" />

      {/* 2. superfície: rotas a partir do domínio */}
      {ROUTES.map((r, i) => (
        <g key={r.label}>
          <motion.path
            d={routePath(r.y)}
            fill="none"
            stroke="var(--color-border-strong)"
            strokeWidth={1.2}
            style={{ pathLength: pick(routes[i] as MotionValue<number>) }}
          />
          {beams ? (
            <path
              d={routePath(r.y)}
              pathLength={1}
              fill="none"
              stroke="var(--color-ember-hot)"
              strokeWidth={2}
              strokeLinecap="butt"
              className="hiw-beam"
              style={{ animationDelay: `${i * 0.45}s` }}
            />
          ) : null}
          <Node
            x={ROUTE_X}
            y={r.y}
            w={ROUTE_W}
            label={r.label}
            reveal={pick(routeNodes[i] as MotionValue<number>)}
            tone={r.hit ? "base" : "muted"}
            icon={r.hit ? "bug" : "search"}
          />
        </g>
      ))}

      {/* 3. prova: as rotas com achado convergem no .md */}
      {ROUTES.filter((r) => r.hit).map((r) => (
        <motion.path
          key={`c-${r.label}`}
          d={proofPath(r.y)}
          fill="none"
          stroke="var(--color-ember)"
          strokeWidth={1.5}
          style={{ pathLength: pick(converge) }}
        />
      ))}
      <motion.g style={{ opacity: pick(proof) }}>
        <path
          d={`M ${PROOF.x} ${PROOF.y} h ${PROOF.w - 22} l 22 22 v ${PROOF.h - 22} h ${-PROOF.w} z`}
          fill="var(--color-surface-elevated)"
          stroke="var(--color-ember)"
          strokeWidth={1.2}
        />
        <path d={`M ${PROOF.x + PROOF.w - 22} ${PROOF.y} v 22 h 22`} fill="none" stroke="var(--color-ember)" strokeWidth={1.2} />
        <text x={PROOF.x + 12} y={PROOF.y + 24} fill="var(--color-alabaster-100)" style={{ font: "600 12px var(--font-mono)" }}>
          F-1042.md
        </text>
        {[44, 56, 68].map((y, i) => (
          <rect key={y} x={PROOF.x + 12} y={PROOF.y + y} width={[86, 70, 92][i]} height={3} fill="var(--color-void-600)" />
        ))}
        <text
          x={PROOF.x + 12}
          y={PROOF.y + 96}
          fill={sealed ? "var(--color-ember-hot)" : "var(--color-alabaster-400)"}
          style={{ font: "500 9.5px var(--font-mono)", transition: "fill 400ms" }}
        >
          sha256 6f02…d036
        </text>
      </motion.g>
      {sealed ? (
        <g className="hiw-seal">
          <circle cx={PROOF.x + PROOF.w} cy={PROOF.y + PROOF.h} r={13} fill="var(--color-ember)" />
          <path
            d={`M ${PROOF.x + PROOF.w - 5} ${PROOF.y + PROOF.h} l 3.5 3.5 l 6.5 -7`}
            fill="none"
            stroke="var(--color-on-ember)"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ) : null}
    </svg>
  );
}
