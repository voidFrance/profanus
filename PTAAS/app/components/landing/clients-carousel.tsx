"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
  useTransform,
  type AnimationPlaybackControls,
} from "motion/react";
import { CLIENTS } from "@/components/landing/clients";

/** Velocidade de cruzeiro da esteira (px/s). */
const SPEED = 40;
/** Constante de tempo da travagem/arranque ao parar e retomar (s). */
const RAMP = 0.3;
/** Quanto da velocidade do arraste se projeta depois de soltar (s). */
const FLING = 0.25;
/** Mola sem ricochete para setas, foco e fim de arraste. */
const SETTLE = { type: "spring", duration: 0.5, bounce: 0 } as const;

const N = CLIENTS.length;

/** Leva v para (-loop, 0]: a posição visível dentro de uma volta. */
const wrap = (v: number, loop: number) => (loop > 0 ? ((v % loop) - loop) % loop : 0);

/**
 * Esteira "Quem acreditou primeiro": os cartões correm sem fim (a lista é
 * desenhada duas vezes; a cópia é inert e aria-hidden) e o deslocamento volta
 * ao início a cada volta completa. Trava suave com o rato por cima, foco
 * dentro, arraste, fora de vista ou o botão de pausa (WCAG 2.2.2) e
 * retoma com a mesma rampa. Arrastar, setas e ← → avançam um cartão; a barra
 * ember mostra a posição na volta. Movimento reduzido: sem esteira, saltos
 * sem mola.
 */
export function ClientsCarousel() {
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  /** arraste ou mola em curso: a esteira não empurra por cima */
  const busy = useRef(false);
  const glide = useRef<AnimationPlaybackControls | null>(null);
  const loop = useRef(0);
  const step = useRef(0);
  const running = useRef(false);
  /** deslocamento acumulado, sem limite; x é a sua projeção numa volta */
  const raw = useMotionValue(0);
  const x = useMotionValue(0);
  const frac = useMotionValue(0);
  const thumbA = useTransform(frac, (f) => `${f * N * 100}%`);
  const thumbB = useTransform(frac, (f) => `${(f - 1) * N * 100}%`);
  const reduce = useReducedMotion() === true;
  const inView = useInView(root, { amount: 0.2 });
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [held, setHeld] = useState(false);

  const project = (v: number) => {
    const px = wrap(v, loop.current);
    x.set(px);
    frac.set(loop.current > 0 ? -px / loop.current : 0);
    if (step.current > 0) setIndex(Math.round(-px / step.current) % N);
  };
  useMotionValueEvent(raw, "change", project);

  running.current = !reduce && !paused && !held && inView && N > 1;

  useEffect(() => {
    const vp = viewport.current;
    const tr = track.current;
    if (!vp || !tr) return;
    const measure = () => {
      const cards = tr.children as HTMLCollectionOf<HTMLElement>;
      const first = cards[0]?.offsetLeft ?? 0;
      loop.current = (cards[N]?.offsetLeft ?? first) - first;
      step.current = (cards[1]?.offsetLeft ?? first) - first;
      project(raw.get());
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
    // project só lê refs e motion values estáveis
  }, [raw]);

  useEffect(() => {
    if (reduce || !inView) return;
    let prev = performance.now();
    let rate = 0;
    let raf = 0;
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (busy.current) rate = 0;
      else {
        rate += ((running.current ? 1 : 0) - rate) * (1 - Math.exp(-dt / RAMP));
        if (rate > 0.001) raw.set(raw.get() - SPEED * rate * dt);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [reduce, inView, raw]);

  const glideTo = (target: number, velocity = 0) => {
    busy.current = true;
    glide.current?.stop();
    const anim = animate(raw, target, reduce ? { duration: 0 } : { ...SETTLE, velocity });
    glide.current = anim;
    anim.then(() => {
      if (glide.current === anim) busy.current = false;
    });
  };

  /** dir +1 traz o cartão seguinte para o início; -1 o anterior. */
  const shift = (dir: 1 | -1) => {
    const s = step.current;
    if (s > 0) glideTo((Math.round(raw.get() / s) - dir) * s);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") shift(1);
    else if (e.key === "ArrowLeft") shift(-1);
    else return;
    e.preventDefault();
  };

  /** Tab num cartão fora de vista: alinha-o ao início pelo caminho mais curto. */
  const onSlideFocus = (el: HTMLElement) => {
    if (viewport.current) viewport.current.scrollLeft = 0;
    const first = (track.current?.children[0] as HTMLElement | undefined)?.offsetLeft ?? 0;
    glideTo(raw.get() + (-(el.offsetLeft - first) - x.get()));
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
      <div
        ref={viewport}
        className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_4%,black_96%,transparent)]"
      >
        <motion.div
          ref={track}
          style={{ x }}
          onPanStart={() => {
            dragged.current = true;
            busy.current = true;
            glide.current?.stop();
          }}
          onPan={(_, info) => raw.set(raw.get() + info.delta.x)}
          onPanEnd={(_, info) => glideTo(raw.get() + info.velocity.x * FLING, info.velocity.x)}
          onClickCapture={(e) => {
            if (dragged.current) e.preventDefault();
            dragged.current = false;
          }}
          onPointerDown={() => {
            dragged.current = false;
          }}
          className="flex touch-pan-y gap-3 select-none md:gap-5 hover-fine:cursor-grab active:cursor-grabbing"
        >
          {[...CLIENTS, ...CLIENTS].map((client, i) => {
            const clone = i >= N;
            return (
              <div
                key={`${client.name}-${clone ? "b" : "a"}`}
                role={clone ? undefined : "group"}
                aria-roledescription={clone ? undefined : "slide"}
                aria-label={clone ? undefined : `${i + 1} de ${N}`}
                aria-hidden={clone || undefined}
                inert={clone}
                onFocus={(e) => onSlideFocus(e.currentTarget)}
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
            );
          })}
        </motion.div>
      </div>

      <div className="mt-5 flex items-center gap-5">
        <p aria-live={running.current ? "off" : "polite"} className="font-mono text-micro font-medium tabular-nums text-alabaster-400">
          <span className="text-alabaster-100">{String(index + 1).padStart(2, "0")}</span>
          {" / "}
          {String(N).padStart(2, "0")}
        </p>
        <div aria-hidden="true" className="relative h-px flex-1 overflow-hidden bg-void-700">
          <motion.span className="absolute inset-y-0 left-0 bg-ember" style={{ width: `${100 / N}%`, x: thumbA }} />
          <motion.span className="absolute inset-y-0 left-0 bg-ember" style={{ width: `${100 / N}%`, x: thumbB }} />
        </div>
        <div className="flex gap-2">
          {N < 2 ? null : (
            <button
              type="button"
              aria-label={paused ? "Retomar rotação automática" : "Pausar rotação automática"}
              onClick={() => setPaused((p) => !p)}
              className="motion-reduce:hidden inline-flex size-11 items-center justify-center border border-void-700 font-mono text-micro text-alabaster-200 transition-colors duration-140 ease-smooth hover-fine:border-ember hover-fine:text-ember-text active:translate-y-px"
            >
              <svg aria-hidden="true" viewBox="0 0 12 12" width="12" height="12" fill="currentColor">
                {paused ? <path d="M3 1.5v9l7.5-4.5z" /> : <path d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z" />}
              </svg>
            </button>
          )}
          {([
            ["Anterior", -1, "←"],
            ["Próximo", 1, "→"],
          ] as const).map(([label, dir, glyph]) => (
            <button
              key={label}
              type="button"
              aria-label={`${label} cartão`}
              onClick={() => shift(dir)}
              className="inline-flex size-11 items-center justify-center border border-void-700 font-mono text-body text-alabaster-200 transition-colors duration-140 ease-smooth hover-fine:border-ember hover-fine:text-ember-text active:translate-y-px"
            >
              <span aria-hidden="true">{glyph}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
