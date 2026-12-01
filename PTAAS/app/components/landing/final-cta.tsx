import Link from "next/link";
import { SpecularEdge } from "@/components/fx/specular-edge";
import { Reveal } from "@/components/landing/motion-primitives";
import { HazardBand } from "@/components/hud/hazard-band";
import { Readout } from "@/components/hud/readout";
import { StatusStrip } from "@/components/hud/status-strip";
import { SysClock } from "@/components/hud/sys-clock";

/** Pedido: faixa de 3 células sob a faixa de perigo. Âncora `#pedido` usada pelo nav e pelos planos. */
export function FinalCta() {
  return (
    <section id="pedido" aria-labelledby="pedido-title" className="relative scroll-mt-16 border-t border-void-700">
      <HazardBand />
      <div className="px-4 pb-24 pt-12 md:px-5 lg:px-8 lg:pb-32 lg:pt-20">
        <div className="mx-auto max-w-[1280px]">
          <div className="grid gap-px border border-void-700 bg-void-700 lg:grid-cols-3">
            <div className="flex flex-col justify-between gap-8 bg-void-950 p-4 sm:p-8">
              <Reveal>
                <h2
                  id="pedido-title"
                  className="text-balance font-display text-h2 font-bold uppercase text-alabaster-100"
                >
                  Comece pela posse.
                  <span className="block text-ember-text">O resto é prova.</span>
                </h2>
              </Reveal>
              <Link
                href="/registro"
                className="cta-sheen group inline-flex h-11 w-fit items-center justify-center gap-2 bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-colors duration-140 ease-smooth hover-fine:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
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
            </div>

            <div className="flex flex-col gap-3 bg-void-950 p-4 sm:p-8">
              <p className="flex items-baseline gap-2 text-micro font-medium uppercase tabular-nums text-alabaster-400">
                <span>SIS_HORA</span>
                <SysClock className="text-alabaster-100" />
                <span>UTC</span>
              </p>
              <StatusStrip />
              <Readout k="MODO" v="SOMENTE LEITURA" />
              <Readout k="LIMITE" v="TAXA LIMITADA" />
            </div>

            <div className="flex flex-col justify-between gap-6 bg-void-950 p-4 sm:p-8">
              <p className="text-pretty text-body text-alabaster-300">
                Aponte um domínio, confirme a posse e receba a primeira varredura com
                evidência. Sem agente instalado, sem cartão.
              </p>
              <p className="text-balance font-mono text-micro font-medium uppercase text-alabaster-400">
                só superfícies com posse comprovada
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
