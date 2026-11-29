"use client";

import { useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
  type MotionValue,
} from "motion/react";
import { useReducedSafe } from "@/components/landing/motion-kit";
import { AnimatedIcon, type AnimatedIconName } from "@/components/ui/animated-icon";

/**
 * "Como funciona" contado com o scroll: a secção fica presa ao ecrã e um
 * diagrama vetorial desenha-se à medida que se rola — posse (TXT) →
 * superfície (rotas, com feixes a correr) → prova (.md com hash).
 * SVG com viewBox: escala sem perder nitidez. Reduced-motion: tudo desenhado,
 * sem fixação.
 */

const STEPS = [
  {
    title: "Primeiro, a posse.",
    body: "Um registro TXT em _profanus.loja.exemplo.com.br prova que o domínio é seu. Sem ele, nenhum pedido sai.",
  },
  {
    title: "Depois, a superfície.",
    body: "Cada rota descoberta é testada em modo leitura e com taxa limitada: autorização, sessão, injeção e lógica.",
  },
  {
    title: "No fim, a prova.",
    body: "O que se confirma vira um arquivo .md com pedido, resposta, correção e o hash que o sela.",
  },
] as const;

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
      <rect x={x} y={y} width={w} height={34} rx={6} fill="var(--color-surface-elevated)" stroke={stroke} strokeWidth={1} />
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

function Diagram({ p, reduced }: { p: MotionValue<number>; reduced: boolean }) {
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
        <linearGradient id="hiw-beam" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="var(--color-ember)" stopOpacity="0" />
          <stop offset="0.6" stopColor="var(--color-ember-hot)" />
          <stop offset="1" stopColor="var(--color-alabaster-100)" />
        </linearGradient>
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
          strokeLinecap="round"
          strokeLinejoin="round"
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
              stroke="url(#hiw-beam)"
              strokeWidth={2}
              strokeLinecap="round"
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
          <rect key={y} x={PROOF.x + 12} y={PROOF.y + y} width={[86, 70, 92][i]} height={3} rx={1.5} fill="var(--color-void-600)" />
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

export function HowItWorks() {
  const reduced = useReducedSafe();
  const ref = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [step, setStep] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    const next = v < 0.33 ? 0 : v < 0.66 ? 1 : 2;
    setStep((prev) => (prev === next ? prev : next));
  });
  const progressBar = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <section
      ref={ref}
      id="como-funciona"
      aria-labelledby="como-title"
      className={`relative px-5 sm:px-6 ${reduced ? "landing-section" : "h-[300vh]"}`}
    >
      <div className={reduced ? "" : "sticky top-0 flex h-dvh items-center pt-20 lg:pt-0"}>
        <div className="mx-auto grid w-full max-w-[1180px] items-center gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
          <div className="order-2 lg:order-1">
            <h2 id="como-title" className="type-display text-[1.75rem] font-semibold tracking-[-0.03em] text-alabaster-100 sm:text-h2">
              Como funciona.
            </h2>
            {/* trilho de progresso da história */}
            <div aria-hidden="true" className="mt-4 h-px w-full max-w-sm bg-void-700 lg:mt-6">
              <motion.div className="h-px origin-left bg-ember" style={{ scaleX: reduced ? 1 : progressBar }} />
            </div>
            <ol className="mt-5 space-y-3 lg:mt-6 lg:space-y-5">
              {STEPS.map((s, i) => {
                const active = reduced || i === step;
                return (
                  <li
                    key={s.title}
                    className="hiw-step max-w-md"
                    data-active={active ? "true" : "false"}
                    aria-current={!reduced && i === step ? "step" : undefined}
                  >
                    <h3 className="text-lg font-medium tracking-[-0.01em] text-alabaster-100">{s.title}</h3>
                    <p
                      className={`mt-1.5 text-[15px] leading-relaxed text-alabaster-300 ${active ? "" : "max-lg:hidden"}`}
                    >
                      {s.body}
                    </p>
                  </li>
                );
              })}
            </ol>
          </div>
          <div className="order-1 rounded-xl border border-void-700 bg-void-900/60 p-3 sm:p-5 lg:order-2">
            <Diagram p={scrollYProgress} reduced={reduced} />
          </div>
        </div>
      </div>
    </section>
  );
}
