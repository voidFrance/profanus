"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Palavra que troca letra por letra (sai subindo, entra com desfoque).
 * O nome acessível é sempre a primeira palavra; a troca é só visual.
 */
export function WordSwap({
  words,
  interval = 2600,
  className = "",
}: {
  words: readonly string[];
  interval?: number;
  className?: string;
}) {
  const [index, setIndex] = useState(0);
  const [previous, setPrevious] = useState<number | null>(null);
  const [width, setWidth] = useState<number | null>(null);
  const measure = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      setIndex((current) => {
        setPrevious(current);
        return (current + 1) % words.length;
      });
    }, interval);
    return () => window.clearInterval(id);
  }, [interval, words.length]);

  useLayoutEffect(() => {
    if (measure.current) setWidth(measure.current.getBoundingClientRect().width);
  }, [index]);

  const word = words[index] ?? "";
  const old = previous === null ? null : words[previous] ?? null;

  return (
    <span className={`relative inline-block align-baseline ${className}`}>
      <span className="sr-only">{words[0]}</span>
      <span
        aria-hidden="true"
        className="swap-slot relative inline-block whitespace-nowrap"
        style={width ? { width } : undefined}
      >
        <span key={`in-${index}`} className="inline-block">
          {Array.from(word).map((char, i) => (
            <span key={i} className="swap-char-in" style={{ animationDelay: `${i * 32}ms` }}>
              {char}
            </span>
          ))}
        </span>
        {old ? (
          <span key={`out-${previous}-${index}`} className="absolute left-0 top-0 inline-block">
            {Array.from(old).map((char, i) => (
              <span key={i} className="swap-char-out" style={{ animationDelay: `${i * 18}ms` }}>
                {char}
              </span>
            ))}
          </span>
        ) : null}
      </span>
      <span ref={measure} aria-hidden="true" className="invisible absolute left-0 top-0 whitespace-nowrap">
        {word}
      </span>
    </span>
  );
}
