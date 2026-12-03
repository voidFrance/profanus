import { ClientsCarousel } from "@/components/landing/clients-carousel";
import { SectionShell } from "@/components/landing/section-shell";

/**
 * Faixa de clientes: só o carrossel arrastável (3 cartões visíveis ≥1024,
 * 2 ≥768, 1 e um pedaço do próximo abaixo). O título fica para leitores de
 * ecrã; os logos falam por si.
 */
export function ClientsMarquee() {
  return (
    <SectionShell titleId="clients-title" className="landing-strip border-t border-void-700">
      <h2 id="clients-title" className="sr-only">
        Empresas que já autorizaram varreduras do Profanus
      </h2>
      <ClientsCarousel />
    </SectionShell>
  );
}
