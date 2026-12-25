import { PlanComparison } from "@/app/precos/plan-comparison";
import { SectionShell } from "./section-shell";

export function Plans() {
  return (
    <SectionShell id="planos" titleId="planos-title" className="border-t border-void-700">
      <p className="pf-eyebrow">Assinatura</p>
      <h2 id="planos-title" className="mt-3 mb-8 font-display text-alabaster-100">
        Planos e preços
      </h2>
      <PlanComparison />
    </SectionShell>
  );
}
