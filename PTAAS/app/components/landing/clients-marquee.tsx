import { ClientsCarousel } from "@/components/landing/clients-carousel";
import { SectionShell } from "@/components/landing/section-shell";
import { Reveal } from "@/components/landing/motion-primitives";

/**
 * "Quem acreditou primeiro": título e o carrossel arrastável de clientes
 * (3 cartões visíveis ≥1024, 2 ≥768, 1 e um pedaço do próximo abaixo).
 */

export function ClientsMarquee() {
  return (
    <SectionShell titleId="clients-title" className="border-t border-void-700">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:gap-8">
        <Reveal>
          <h2 id="clients-title" className="font-display text-h2 font-bold uppercase text-alabaster-100">
            Quem acreditou primeiro.
            <span className="block text-ember-text">E abriu a superfície para nós.</span>
          </h2>
          <p className="mt-3 max-w-xs text-body text-alabaster-400">
            Empresas que autorizaram as primeiras varreduras do Profanus e receberam cada achado com prova.
          </p>
        </Reveal>
      </div>
      <ClientsCarousel />
    </SectionShell>
  );
}
