import type { ReactNode } from "react";
import { SectionLabel } from "@/components/hud/section-label";

/**
 * Casca das secções da landing: o trilho "/NN Título" à esquerda (≥1024) ou
 * acima (<1024) e o conteúdo na coluna principal. Largura de conteúdo 1280.
 */
export function SectionShell({
  id,
  titleId,
  index,
  label,
  className = "",
  children,
}: {
  id?: string;
  titleId: string;
  index: string;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      {...(id ? { id } : {})}
      aria-labelledby={titleId}
      className={`landing-section relative px-4 md:px-5 lg:px-8 ${className}`}
    >
      <div className="mx-auto grid max-w-[1280px] gap-8 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-6">
        <div>
          <SectionLabel index={index} className="lg:sticky lg:top-24">
            {label}
          </SectionLabel>
        </div>
        <div className="min-w-0">{children}</div>
      </div>
    </section>
  );
}
