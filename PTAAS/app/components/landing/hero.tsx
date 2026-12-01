import type { CSSProperties } from "react";
import Link from "next/link";
import { ConsoleFrame } from "@/components/landing/console-frame";
import { HeroTerminal } from "@/components/landing/hero-terminal";
import { HeroField } from "@/components/landing/hero-field";
import { Crosshair } from "@/components/hud/frame";
import { SectionLabel } from "@/components/hud/section-label";
import { SysClock } from "@/components/hud/sys-clock";
import { TerminalCursor } from "@/components/fx/terminal-cursor";

/** Atraso da entrada CSS (`.hero-enter`, landing.css). */
const enter = (ms: number) => ({ style: { "--d": `${ms}ms` } as CSSProperties });

/**
 * Herói (componente de servidor): manchete em display, prova à direita; o
 * frame sobrepõe a manchete a partir de 1024. A entrada é CSS e termina
 * visível sem JS; as ilhas cliente são só o campo WebGL, o relógio e a consola.
 */
export function Hero() {

  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate px-4 pb-20 pt-28 md:px-5 lg:px-8 lg:pb-32 lg:pt-32"
    >
      {/* Grade exposta: réguas verticais e cruzes nos cantos. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden lg:block">
        <div className="mx-auto grid h-full max-w-[1280px] grid-cols-4 border-x border-void-700/60">
          <span className="border-r border-void-700/60" />
          <span className="border-r border-void-700/60" />
          <span className="border-r border-void-700/60" />
          <span />
        </div>
      </div>

      <div className="relative mx-auto max-w-[1280px]">
        <div className="grid gap-5 lg:grid-cols-12 lg:gap-6">
          <div className="lg:col-span-12">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-void-700 pt-2 text-micro font-medium uppercase tabular-nums">
              <SectionLabel index="01" className="max-w-64 flex-1 border-t-0 pt-0">
                Superfície
              </SectionLabel>
              <p className="flex items-center gap-2 text-alabaster-400">
                <span>SIS_HORA</span>
                <SysClock className="text-alabaster-100" />
                <span>UTC</span>
              </p>
            </div>
          </div>

          <div className="relative z-20 lg:col-start-1 lg:col-end-9 lg:row-start-2">
            <h1
              id="hero-title"
              className="font-display text-display font-bold uppercase text-balance text-alabaster-100"
            >
              <span className="hero-line" style={{ "--i": 0 } as CSSProperties}>
                A superfície muda.
              </span>
              <span className="hero-line text-ember-text" style={{ "--i": 1 } as CSSProperties}>
                A prova acompanha.
              </span>
            </h1>

            <p
              {...enter(260)}
              className="hero-enter mt-8 max-w-[34rem] text-pretty text-body text-alabaster-300"
            >
              Verificação contínua da superfície de ataque. Cada achado chega com o
              pedido, a resposta e o hash — pronto para colar no ticket.
            </p>

            <div
              {...enter(320)}
              className="hero-enter mt-8 flex flex-col items-start gap-5 sm:flex-row sm:items-center"
            >
              <Link
                href="/#pedido"
                className="group inline-flex h-11 items-center justify-center gap-2 bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
              >
                Pedir varredura
                <span
                  aria-hidden="true"
                  className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
                >
                  ↗
                </span>
              </Link>
              <Link
                href="/#exemplo"
                className="inline-flex h-11 items-center font-mono text-micro font-medium uppercase text-alabaster-300 underline decoration-void-600 decoration-1 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:decoration-ember"
              >
                Ver um relatório de exemplo
              </Link>
            </div>

            <div {...enter(380)} className="hero-enter mt-8 space-y-3">
              <HeroTerminal />
              <p className="flex items-center text-micro font-medium uppercase text-alabaster-300">
                <span aria-hidden="true" className="mr-2 text-ember-text">
                  &gt;
                </span>
                POSSE PRIMEIRO
                <TerminalCursor className="ml-1 text-ember" />
              </p>
            </div>
          </div>

          <HeroField className="relative z-0 hidden h-[15rem] lg:col-start-9 lg:col-end-13 lg:row-start-2 lg:block" />

          <div
            {...enter(180)}
            className="hero-enter relative z-10 min-w-0 lg:col-start-7 lg:col-end-13 lg:row-start-2 lg:mt-[11rem]"
          >
            <ConsoleFrame />
            <p className="sr-only">
              Prévia do console: doze alvos monitorados, um achado crítico e duas
              varreduras em execução. A lista mostra três alvos, com severidade
              crítica, alta e média.
            </p>
          </div>
        </div>

        <div className="hidden lg:block">
          <Crosshair corner="tl" />
          <Crosshair corner="tr" />
        </div>
      </div>
    </section>
  );
}
