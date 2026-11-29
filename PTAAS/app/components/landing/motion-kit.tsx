"use client";

/**
 * Kit de movimento da landing (v2.2).
 *
 * Contrato da casa: só transform/opacity (blur apenas na entrada), tudo
 * colapsa para o estado final com prefers-reduced-motion, SSR já traz o
 * texto final (sem JS a página fica completa), zero alocação por frame.
 */

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { motion, useInView, useReducedMotion } from "motion/react";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/**
 * `useReducedMotion` seguro para SSR: o servidor não conhece a preferência,
 * por isso o primeiro render do cliente devolve `false` (igual ao HTML) e só
 * depois da montagem passa ao valor real. Evita erros de hidratação.
 */
export function useReducedSafe(): boolean {
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted && Boolean(reduced);
}

/* ------------------------------------------------------------------ */
/* SplitWords — título que entra palavra a palavra                     */
/* ------------------------------------------------------------------ */

type Segment = { text: string; className?: string };

/**
 * Divide segmentos em palavras e revela cada uma (sobe + desfoca → nítida).
 * O texto continua a ser um só nó de leitura para leitores de ecrã: as
 * palavras são `inline-block` dentro do mesmo heading.
 */
export function SplitWords({
  segments,
  delay = 0,
  stagger = 0.045,
  onView = true,
  lineBreaks = false,
}: {
  segments: ReadonlyArray<Segment>;
  delay?: number;
  stagger?: number;
  /** true: dispara ao entrar no viewport; false: dispara na montagem. */
  onView?: boolean;
  /** true: cada segmento numa linha própria (herói). */
  lineBreaks?: boolean;
}) {
  const reduced = useReducedSafe();
  let index = 0;

  return (
    <>
      {segments.map((segment, s) => {
        const words = segment.text.split(" ").filter(Boolean);
        const content = words.map((word, w) => {
          const i = index++;
          const last = w === words.length - 1;
          // eixos finais da palavra (Mona Sans variável): título expandido e
          // pesado; contraponto (type-whisper) condensado e leve
          const whisper = (segment.className ?? "").includes("type-whisper");
          const axes = whisper ? { wdth: 76, wght: 330 } : { wdth: 112, wght: 680 };
          const target = { opacity: 1, y: "0em", "--wdth": axes.wdth, "--wght": axes.wght };
          return (
            <Fragment key={w}>
              <motion.span
                className="split-word inline-block"
                initial={reduced ? false : { opacity: 0, y: "0.32em", "--wdth": 125, "--wght": 220 }}
                {...(onView
                  ? { whileInView: target, viewport: { once: true, margin: "0px 0px -10% 0px" } }
                  : { animate: target })}
                transition={{ duration: 1.05, ease: EASE_OUT, delay: delay + i * stagger }}
              >
                {word}
              </motion.span>
              {last ? "" : " "}
            </Fragment>
          );
        });

        const Wrapper = lineBreaks ? "span" : Fragment;
        const wrapperProps = lineBreaks
          ? { className: `block ${segment.className ?? ""}` }
          : {};
        return (
          <Fragment key={s}>
            {lineBreaks ? (
              <Wrapper {...wrapperProps}>{content}</Wrapper>
            ) : (
              <span className={segment.className}>{content}</span>
            )}
            {!lineBreaks && s < segments.length - 1 ? " " : null}
          </Fragment>
        );
      })}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Scramble — texto que "descodifica" até ao valor final               */
/* ------------------------------------------------------------------ */

const HEX = "0123456789abcdef";

/**
 * Mostra `text` a resolver da esquerda para a direita a partir de ruído
 * hexadecimal. Escreve direto em `textContent` (sem re-render por frame).
 * SSR e reduced-motion mostram o valor final.
 */
export function Scramble({
  text,
  duration = 1.4,
  className,
  charset = HEX,
}: {
  text: string;
  duration?: number;
  className?: string;
  charset?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -8% 0px" });
  const reduced = useReducedSafe();

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView || reduced) {
      if (el) el.textContent = text;
      return;
    }
    let raf = 0;
    let start = 0;
    let lastPaint = 0;
    const chars = text.split("");
    const out = new Array<string>(chars.length);
    const tick = (now: number) => {
      if (!start) start = now;
      const t = Math.min(1, (now - start) / (duration * 1000));
      // ~30 fps chega para ruído; poupa layout.
      if (now - lastPaint > 33 || t === 1) {
        lastPaint = now;
        const solved = Math.floor(t * chars.length);
        for (let i = 0; i < chars.length; i++) {
          const c = chars[i] ?? "";
          out[i] =
            i < solved || c === " "
              ? c
              : charset.charAt(Math.floor(Math.random() * charset.length));
        }
        el.textContent = out.join("");
      }
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced, text, duration, charset]);

  return (
    <span ref={ref} className={className} aria-label={text}>
      {text}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* TypeLines — bloco de código que "imprime" linha a linha             */
/* ------------------------------------------------------------------ */

/**
 * Progressive enhancement: sem JS as linhas estão visíveis. Com JS, o
 * bloco fica `armed` (escondido) até entrar no viewport e depois cada
 * linha entra com um atraso escalonado (CSS, sem rAF).
 */
export function TypeLines({
  body,
  highlight,
  step = 55,
  start = 0,
}: {
  body: string;
  /** Linhas que contêm este texto ficam marcadas (a prova). */
  highlight?: ReadonlyArray<string>;
  step?: number;
  start?: number;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const reduced = useReducedSafe();
  const inView = useInView(ref, { once: true, margin: "0px 0px -15% 0px" });
  const [state, setState] = useState<"static" | "armed" | "play">("static");

  useEffect(() => {
    if (reduced) {
      setState("static");
      return;
    }
    setState((s) => (s === "static" ? "armed" : s));
  }, [reduced]);

  useEffect(() => {
    if (inView && !reduced) setState("play");
  }, [inView, reduced]);

  const lines = body.split("\n");
  return (
    <code ref={ref} className="type-lines block" data-state={state}>
      {lines.map((line, i) => {
        const hot = highlight?.some((h) => line.includes(h)) ?? false;
        return (
          <span
            key={i}
            className={`tl block ${hot ? "tl-hot" : ""}`}
            style={{ "--tl-d": `${start + i * step}ms` } as CSSProperties}
          >
            {line || " "}
          </span>
        );
      })}
    </code>
  );
}

/* ------------------------------------------------------------------ */
/* CountTo — número que sobe ao entrar (pt-BR)                         */
/* ------------------------------------------------------------------ */

const EASE_OUT_EXPO = (t: number) => (t === 1 ? 1 : 1 - Math.pow(2, -10 * t));

export function CountTo({
  value,
  prefix = "",
  duration = 1.3,
  delay = 0,
  className,
}: {
  value: number;
  prefix?: string;
  duration?: number;
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduced = useReducedSafe();
  const final = `${prefix}${new Intl.NumberFormat("pt-BR").format(value)}`;

  useEffect(() => {
    const el = ref.current;
    if (!el || !inView || reduced) return;
    const fmt = new Intl.NumberFormat("pt-BR");
    let raf = 0;
    let t0 = 0;
    const step = (now: number) => {
      if (!t0) t0 = now;
      const t = Math.min(1, (now - t0) / (duration * 1000));
      el.textContent = `${prefix}${fmt.format(Math.round(EASE_OUT_EXPO(t) * value))}`;
      if (t < 1) raf = requestAnimationFrame(step);
    };
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(step);
    }, delay * 1000);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [inView, reduced, value, prefix, duration, delay]);

  return (
    <span ref={ref} className={`tabular-nums ${className ?? ""}`} aria-label={final}>
      {final}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* PointerGlow — luz que segue o ponteiro dentro de um cartão          */
/* ------------------------------------------------------------------ */

/**
 * Escreve `--gx`/`--gy` no elemento; o CSS (`.pointer-glow`) desenha a luz
 * num `::before`. Só ponteiro fino; sem rAF, sem re-render.
 */
export function PointerGlow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`pointer-glow ${className ?? ""}`}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const el = event.currentTarget;
        const rect = el.getBoundingClientRect();
        el.style.setProperty("--gx", `${event.clientX - rect.left}px`);
        el.style.setProperty("--gy", `${event.clientY - rect.top}px`);
      }}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* DrawMark — ✓ / ✗ que se desenham ao entrar                          */
/* ------------------------------------------------------------------ */

export function DrawMark({
  kind,
  delay = 0,
  className,
}: {
  kind: "check" | "cross";
  delay?: number;
  className?: string;
}) {
  const ref = useRef<SVGSVGElement | null>(null);
  const inView = useInView(ref, { once: true, margin: "0px 0px -10% 0px" });
  const reduced = useReducedSafe();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // SSR / sem JS / reduced: desenhado. Com JS: escondido até entrar.
  const state = !mounted || reduced ? "static" : inView ? "true" : "false";
  return (
    <svg
      ref={ref}
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`draw-mark ${className ?? ""}`}
      data-in={state}
      style={{ "--dm-d": `${delay}ms` } as CSSProperties}
    >
      {kind === "check" ? (
        <path d="M3 8.5l3.2 3.2L13 4.8" pathLength={1} />
      ) : (
        <>
          <path d="M4 4l8 8" pathLength={1} />
          <path d="M12 4l-8 8" pathLength={1} style={{ "--dm-d2": "90ms" } as CSSProperties} />
        </>
      )}
    </svg>
  );
}
