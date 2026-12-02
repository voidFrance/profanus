"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
} from "motion/react";
import { CLIENTS } from "@/components/landing/clients";
import { DUR, EASE_SMOOTH } from "@/lib/motion";

/** Mola sem ricochete: o trilho assenta no cartão, não quica. */
const SETTLE = { type: "spring", duration: 0.5, bounce: 0 } as const;
/** Quanto da velocidade do arraste projeta o destino (segundos). */
const FLING = 0.2;
/** Tempo em cada paragem antes de avançar sozinho (ms). */
const DWELL = 5000;

/**
 * Carrossel "Quem acreditou primeiro": avança sozinho a cada DWELL e volta ao
 * início no fim; a barra ember enche como relógio da paragem. Para com o
 * rato por cima, foco dentro, arraste, fora de vista, separador oculto ou o
 * botão de pausa (WCAG 2.2.2). Arrastar, setas, ← → e Tab continuam a mandar.
 * Os pontos de paragem são o offsetLeft de cada cartão, limitados ao fim do
 * trilho, medidos de novo a cada resize. Movimento reduzido: sem autoplay,
 * saltos sem mola.
 */
export function ClientsCarousel() {
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const dragging = useRef(false);
  const elapsed = useRef(0);
  const x = useMotionValue(0);
  const fill = useMotionValue(1);
  const reduce = useReducedMotion() === true;
  const inView = useInView(root, { amount: 0.4 });
  const [stops, setStops] = useState<number[]>([0]);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);
  const indexRef = useRef(0);

  const goTo = useCallback(
    (next: number, list: number[] = stops) => {
      const i = Math.max(0, Math.min(list.length - 1, next));
      indexRef.current = i;
      elapsed.current = 0;
      setIndex(i);
      animate(x, -(list[i] ?? 0), reduce ? { duration: 0 } : SETTLE);
    },
    [stops, reduce, x],
  );

  const autoplay = !reduce && !paused && !held && inView && stops.length > 1;

  useEffect(() => {
    if (!autoplay) {
      animate(fill, (index + 1) / stops.length, reduce ? { duration: 0 } : { duration: DUR.reveal, ease: EASE_SMOOTH });
      return;
    }
    let prev = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      if (!document.hidden && !dragging.current) elapsed.current += now - prev;
      prev = now;
      if (elapsed.current >= DWELL) goTo((indexRef.current + 1) % stops.length);
      fill.set((indexRef.current + elapsed.current / DWELL) / stops.length);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [autoplay, goTo, index, stops.length, fill, reduce]);

  useEffect(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return;
    const measure = () => {
      const max = Math.max(0, tr.scrollWidth - vp.clientWidth);
      const raw = Array.from(tr.children, (el) => Math.min((el as HTMLElement).offsetLeft, max));
      const list = raw.filter((v, i) => i === 0 || v > (raw[i - 1] ?? 0));
      setStops(list);
      const i = Math.min(indexRef.current, list.length - 1);
      indexRef.current = i;
      setIndex(i);
      x.set(-(list[i] ?? 0));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [x]);

  const max = stops[stops.length - 1] ?? 0;
  const last = stops.length - 1;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") goTo(index + 1);
    else if (e.key === "ArrowLeft") goTo(index - 1);
    else if (e.key === "Home") goTo(0);
    else if (e.key === "End") goTo(last);
    else return;
    e.preventDefault();
  };

  /** Tab num cartão fora de vista: traz o cartão (ou o fim do trilho). */
  const onSlideFocus = (slide: number) => {
    const el = track.current?.children[slide] as HTMLElement | undefined;
    if (!el) return;
    const target = Math.min(el.offsetLeft, max);
    const nearest = stops.reduce((b, s, i) => (Math.abs(s - target) < Math.abs((stops[b] ?? 0) - target) ? i : b), 0);
    if (viewport.current) viewport.current.scrollLeft = 0;
    goTo(nearest);
  };

  return (
    <section
      ref={root}
      aria-roledescription="carrossel"
      aria-label="Empresas"
      onKeyDown={onKeyDown}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse") setHeld(true);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setHeld(false);
      }}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) setHeld(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHeld(false);
      }}
      className="mt-8"
    >
      <div ref={viewport} className="overflow-hidden">
        <motion.div
          ref={track}
          drag={max > 0 ? "x" : false}
          dragConstraints={{ left: -max, right: 0 }}
          dragElastic={0.12}
          dragMomentum={false}
          style={{ x }}
          onDragStart={() => {
            dragged.current = true;
            dragging.current = true;
          }}
          onDragEnd={(_, info) => {
            dragging.current = false;
            const projected = -(x.get() + info.velocity.x * FLING);
            const nearest = stops.reduce(
              (b, s, i) => (Math.abs(s - projected) < Math.abs((stops[b] ?? 0) - projected) ? i : b),
              0,
            );
            goTo(nearest);
          }}
          onClickCapture={(e) => {
            if (dragged.current) e.preventDefault();
            dragged.current = false;
          }}
          onPointerDown={() => {
            dragged.current = false;
          }}
          className="flex touch-pan-y gap-3 select-none md:gap-5 hover-fine:cursor-grab active:cursor-grabbing"
        >
          {CLIENTS.map((client, i) => (
            <div
              key={client.name}
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} de ${CLIENTS.length}`}
              onFocus={() => onSlideFocus(i)}
              className="w-[82%] shrink-0 sm:w-[60%] md:w-[calc((100%-1.25rem)/2)] lg:w-[calc((100%-2.5rem)/3)]"
            >
              <a
                href={client.url}
                target="_blank"
                rel="noopener noreferrer"
                draggable={false}
                aria-label={`${client.name}, ${client.about} (abre o site)`}
                className="group block border border-void-700 bg-void-950 outline-offset-2 transition-colors duration-140 ease-smooth hover-fine:border-void-600"
              >
                <span className="block aspect-[16/10] overflow-hidden border-b border-void-700 bg-void-900">
                  <img
                    src={client.screen}
                    alt=""
                    width={960}
                    height={600}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="pointer-events-none size-full object-cover object-top grayscale-[0.6] transition-[filter,scale] duration-200 ease-smooth group-hover-fine:scale-[1.02] group-hover-fine:grayscale-0 group-focus-visible:grayscale-0 motion-reduce:group-hover-fine:scale-100"
                  />
                </span>
                <span className="flex items-center gap-3 p-4">
                  <img
                    src={client.logo}
                    alt=""
                    width={40}
                    height={40}
                    decoding="async"
                    draggable={false}
                    className="pointer-events-none size-10 shrink-0 object-cover"
                  />
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="truncate font-mono text-body font-semibold text-alabaster-200 transition-colors duration-140 ease-smooth group-hover-fine:text-alabaster-100">
                      {client.name}
                      <span
                        aria-hidden="true"
                        className="ml-1.5 inline-block text-ember-text transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
                      >
                        ↗
                      </span>
                    </span>
                    <span className="truncate text-micro text-alabaster-400">{client.about}</span>
                  </span>
                </span>
              </a>
            </div>
          ))}
        </motion.div>
      </div>

      <div className="mt-5 flex items-center gap-5">
        <p aria-live={autoplay ? "off" : "polite"} className="font-mono text-micro font-medium tabular-nums text-alabaster-400">
          <span className="text-alabaster-100">{String(index + 1).padStart(2, "0")}</span>
          {" / "}
          {String(stops.length).padStart(2, "0")}
        </p>
        <div aria-hidden="true" className="relative h-px flex-1 bg-void-700">
          <motion.span
            className="absolute inset-y-0 left-0 w-full origin-left bg-ember"
            style={{ scaleX: fill }}
          />
        </div>
        <div className="flex gap-2">
          {reduce || stops.length < 2 ? null : (
            <button
              type="button"
              aria-label={paused ? "Retomar rotação automática" : "Pausar rotação automática"}
              onClick={() => setPaused((p) => !p)}
              className="inline-flex size-11 items-center justify-center border border-void-700 font-mono text-micro text-alabaster-200 transition-colors duration-140 ease-smooth hover-fine:border-ember hover-fine:text-ember-text active:translate-y-px"
            >
              <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="currentColor">
                {paused ? <path d="M3 1.5v9l7.5-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
              </svg>
            </button>
          )}
          {([
            ["Anterior", -1, "←", index === 0],
            ["Próximo", 1, "→", index === last],
          ] as const).map(([label, dir, glyph, disabled]) => (
            <button
              key={label}
              type="button"
              aria-label={`${label} cartão`}
              disabled={disabled}
              onClick={() => goTo(index + dir)}
              className="inline-flex size-11 items-center justify-center border border-void-700 font-mono text-body text-alabaster-200 transition-colors duration-140 ease-smooth hover-fine:border-ember hover-fine:text-ember-text active:translate-y-px disabled:pointer-events-none disabled:text-void-600"
            >
              <span aria-hidden="true">{glyph}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
