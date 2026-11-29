import type { Metadata } from "next";
import { PageIntro, SiteShell } from "./_components/site-shell";
import { publicBaseUrl } from "./_components/base-url";
import { PLAN_TERMS, PlanGrid } from "@/components/landing/plans";

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: "Planos",
  description:
    "Três regimes de verificação contínua: Essencial, Contínuo e Operado. Alvos, frequência e retenção de evidência. Preços em BRL, sob proposta comercial.",
  alternates: { canonical: "/precos" },
  openGraph: {
    title: "Planos · Profanus",
    description:
      "Essencial, Contínuo e Operado: alvos, frequência e retenção de evidência. Preços em BRL, sob proposta.",
    url: "/precos",
  },
};

export default function PrecosPage() {
  return (
    <SiteShell current="precos">
      <PageIntro
        id="precos-title"
        title="Planos."
        lead="Proposta comercial em BRL, ativada depois da posse validada. Os planos mudam a superfície vigiada, a frequência e a retenção da prova."
      />
      <section aria-label="Planos disponíveis" className="pb-24 pt-14 lg:pb-32">
        <div className="wrap">
          <PlanGrid headingLevel={2} />
          <p className="mt-6 max-w-3xl border-t border-border pt-6 text-[14px] leading-relaxed text-fg-3">
            {PLAN_TERMS}
          </p>
        </div>
      </section>
    </SiteShell>
  );
}
