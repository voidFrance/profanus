"use client";

import { useEffect, useRef, useState } from "react";

const DEFAULT_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/_#";

export interface DecryptedTextProps {
  text: string;
  speed?: number;
  characters?: string;
  className?: string;
  encryptedClassName?: string;
  animateOnHover?: boolean;
  /** Uma vez, quando a linha entra na tela. */
  playOnView?: boolean;
}

/**
 * React Bits (Free) — DecryptedText (modo sequencial no hover, sem deslocamento).
 * Mantém largura estável em fontes monospace e respeita prefers-reduced-motion.
 */
export default function DecryptedText({
  text,
  speed = 26,
  characters = DEFAULT_CHARS,
  className = "",
  encryptedClassName = "opacity-80",
  animateOnHover = true,
  playOnView = false,
}: DecryptedTextProps) {
  const [display, setDisplay] = useState(text);
  const [scrambling, setScrambling] = useState(false);
  const timerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    setDisplay(text);
  }, [text]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, []);

  const stop = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setScrambling(false);
    setDisplay(text);
  };

  const trigger = (fromHover = false) => {
    if (fromHover && !animateOnHover) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    stop();
    const chars = Array.from(text);
    const pool = Array.from(characters);
    let revealed = 0;
    let tick = 0;
    setScrambling(true);

    timerRef.current = window.setInterval(() => {
      tick += 1;
      if (tick % 2 === 0) revealed += 1;
      if (revealed >= chars.length) {
        stop();
        return;
      }
      const next = chars
        .map((ch, idx) => {
          if (ch === " " || idx < revealed) return ch;
          if (idx > revealed + 2) return ch;
          return pool[(idx * 7 + tick * 5) % pool.length] ?? ch;
        })
        .join("");
      setDisplay(next);
    }, speed);
  };

  const triggerRef = useRef(trigger);
  triggerRef.current = trigger;

  useEffect(() => {
    if (!playOnView) return;
    const el = rootRef.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      obs.disconnect();
      triggerRef.current(false);
    }, { threshold: 0.6 });
    obs.observe(el);
    return () => obs.disconnect();
  }, [playOnView, text]);

  return (
    <span
      ref={rootRef}
      className={`rb-decrypt-inline ${className}`.trim()}
      onPointerEnter={() => trigger(true)}
      onPointerLeave={stop}
    >
      <span className="sr-only">{text}</span>
      <span aria-hidden="true" className={scrambling ? encryptedClassName : undefined}>
        {display}
      </span>
    </span>
  );
}
