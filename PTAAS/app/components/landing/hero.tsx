import type { CSSProperties } from "react";
import Link from "next/link";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { ConsoleFrame } from "@/components/landing/console-frame";
import { HeroTerminal } from "@/components/landing/hero-terminal";
import { HeroHeadline } from "@/components/landing/hero-headline";
import { HeroScanner } from "@/components/fx/hero-scanner";
import { Crosshair } from "@/components/hud/frame";
import { SysClock } from "@/components/hud/sys-clock";
import { TerminalCursor } from "@/components/fx/terminal-cursor";

/** Atraso da entrada CSS (`.hero-enter`, landing.css). */
const enter = (ms: number) => ({ style: { "--d": `${ms}ms` } as CSSProperties });

/**
 * Herói (componente de servidor): manchete em display, prova à direita; o
 * frame sobrepõe a manchete a partir de 1024. A entrada é CSS e termina
 * visível sem JS; as ilhas cliente são o Scanner WebGL de fundo, a manchete split-flap, o
 * relógio e a consola.
 */
export function Hero() {

  return (
    <section
      aria-labelledby="hero-title"
      className="relative isolate px-4 pb-20 pt-28 md:px-5 lg:px-8 lg:pb-32 lg:pt-32"
    >
      <HeroScanner />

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
            <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2 border-t border-void-700 pt-2 text-micro font-medium uppercase tabular-nums">
              <p className="flex items-center gap-2 text-alabaster-400">
                <span>SIS_HORA</span>
                <SysClock className="text-alabaster-100" />
                <span>UTC</span>
              </p>
            </div>
          </div>

          <div className="relative z-20 min-w-0 lg:col-start-1 lg:col-end-9 lg:row-start-2">
            <HeroHeadline />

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
                className="relative isolate group inline-flex h-11 items-center justify-center gap-2 bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
              >
                <SpecularEdge />
                <span className="relative z-[2] inline-flex items-center gap-2">
                  Pedir varredura
                  <span
                    aria-hidden="true"
                    className="inline-block transition-transform duration-140 ease-snap group-hover-fine:translate-x-[2px] group-hover-fine:-translate-y-[2px]"
                  >
                    ↗
                  </span>
                </span>
              </Link>
              <Link
                href="/#exemplo"
                className="inline-flex h-11 items-center font-mono text-micro font-medium uppercase text-alabaster-300 underline decoration-void-600 decoration-1 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:decoration-ember"
              >
                Ver um relatório de exemplo
              </Link>
            </div>

            <div {...enter(380)} className="hero-enter mt-8 space-y-3 lg:w-[calc(75%-1.5rem)]">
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
