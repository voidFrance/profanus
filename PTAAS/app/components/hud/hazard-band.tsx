import type { ReactNode } from "react";

/** Faixa de perigo de largura total, com rótulo opcional centrado sobre placa void-950. */
export function HazardBand({ children }: { children?: ReactNode }) {
  return (
    <div className="hazard relative flex w-full items-center justify-center overflow-hidden">
      {children != null ? (
        <span className="max-w-[calc(100%-32px)] truncate bg-void-950 px-3 py-1 text-micro font-medium uppercase text-text-primary">
          {children}
        </span>
      ) : null}
    </div>
  );
}
