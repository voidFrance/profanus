import type { ReactNode } from "react";

/**
 * Casca das secções da landing: conteúdo numa coluna de 1280. O título e o
 * lede marcam o próprio reveal (d=1, d=2).
 */
export function SectionShell({
  id,
  titleId,
  className = "",
  children,
}: {
  id?: string;
  titleId: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      {...(id ? { id } : {})}
      aria-labelledby={titleId}
      className={`landing-section relative px-4 md:px-5 lg:px-8 ${className}`}
    >
      <div className="mx-auto max-w-[1280px] min-w-0">{children}</div>
    </section>
  );
}
