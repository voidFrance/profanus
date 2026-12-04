import type { CSSProperties } from "react";
import { ClientsCarousel } from "@/components/landing/clients-carousel";
import { SectionShell } from "@/components/landing/section-shell";

/**
 * Faixa de clientes: título "nossos primeiros clientes" em varredura
 * branco→ember (React Bits Gradient Text) sobre o carrossel arrastável
 * (3 cartões ≥1024, 2 ≥768, 1 e um pedaço do próximo abaixo).
 */
export function ClientsMarquee() {
  return (
    <SectionShell titleId="clients-title" className="landing-strip border-t border-void-700">
      <h2
        id="clients-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="font-display text-h2 font-bold uppercase tracking-[-0.01em]"
      >
        <span className="client-gradient">Nossos primeiros clientes</span>
      </h2>
      <ClientsCarousel />
    </SectionShell>
  );
}
