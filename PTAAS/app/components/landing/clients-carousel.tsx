"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { CLIENTS } from "@/components/landing/clients";

/** Mola sem ricochete: o trilho assenta no cartão, não quica. */
const SETTLE = { type: "spring", duration: 0.5, bounce: 0 } as const;
/** Quanto da velocidade do arraste projeta o destino (segundos). */
const FLING = 0.2;

/**
 * Carrossel "Quem acreditou primeiro": arrastar (rato ou toque), setas,
 * ← → no teclado e Tab levam o trilho até o cartão. Os pontos de paragem são
 * o offsetLeft de cada cartão, limitados ao fim do trilho, e são medidos de
 * novo a cada resize. Movimento reduzido: saltos sem mola.
 */
export function ClientsCarousel() {
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const dragged = useRef(false);
  const x = useMotionValue(0);
  const reduce = useReducedMotion() === true;
  const [stops, setStops] = useState<number[]>([0]);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);

  const goTo = useCallback(
    (next: number, list: number[] = stops) => {
      const i = Math.max(0, Math.min(list.length - 1, next));
      indexRef.current = i;
      setIndex(i);
      animate(x, -(list[i] ?? 0), reduce ? { duration: 0 } : SETTLE);
    },
    [stops, reduce, x],
  );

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
    <section aria-roledescription="carrossel" aria-label="Empresas" onKeyDown={onKeyDown} className="mt-8">
      <div ref={viewport} className="overflow-hidden">
        <motion.ul
          ref={track}
          drag={max > 0 ? "x" : false}
          dragConstraints={{ left: -max, right: 0 }}
          dragElastic={0.12}
          dragMomentum={false}
          style={{ x }}
          onDragStart={() => {
            dragged.current = true;
          }}
          onDragEnd={(_, info) => {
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
            <li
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
            </li>
          ))}
        </motion.ul>
      </div>

      <div className="mt-5 flex items-center gap-5">
        <p aria-live="polite" className="font-mono text-micro font-medium tabular-nums text-alabaster-400">
          <span className="text-alabaster-100">{String(index + 1).padStart(2, "0")}</span>
          {" / "}
          {String(stops.length).padStart(2, "0")}
        </p>
        <div aria-hidden="true" className="relative h-px flex-1 bg-void-700">
          <span
            className="absolute inset-y-0 left-0 w-full origin-left bg-ember transition-transform duration-200 ease-smooth"
            style={{ transform: `scaleX(${(index + 1) / stops.length})` }}
          />
        </div>
        <div className="flex gap-2">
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
