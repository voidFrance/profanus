"use client";

/**
 * Kit de movimento da landing (v2.2).
 *
 * Contrato da casa: só transform/opacity , tudo
 * colapsa para o estado final com prefers-reduced-motion, SSR já traz o
 * texto final (sem JS a página fica completa), zero alocação por frame.
 */

import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { motion, useInView, useReducedMotion } from "motion/react";
import { DUR, EASE_SMOOTH, STAGGER } from "@/lib/motion";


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
 * Divide segmentos em palavras e revela cada uma com o wipe da esquerda
 * (clip-path 240ms; em reduced-motion só opacidade).
 * O texto continua a ser um só nó de leitura para leitores de ecrã: as
 * palavras são `inline-block` dentro do mesmo heading.
 */
export function SplitWords({
  segments,
  delay = 0,
  stagger = STAGGER,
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
          const hidden = reduced
            ? { opacity: 0 }
            : { opacity: 0, clipPath: "inset(0 100% 0 0)" };
          const shown = reduced
            ? { opacity: 1 }
            : { opacity: 1, clipPath: "inset(0 0% 0 0)" };
          return (
            <Fragment key={w}>
              <motion.span
                className="inline-block"
                initial={hidden}
                {...(onView
                  ? { whileInView: shown, viewport: { once: true, margin: "0px 0px 20% 0px" } }
                  : { animate: shown })}
                transition={{
                  duration: reduced ? 0.12 : DUR.reveal,
                  ease: EASE_SMOOTH,
                  delay: reduced ? 0 : delay + i * Math.min(stagger, STAGGER * 2),
                }}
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
