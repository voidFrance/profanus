"use client";

import type { ReactNode } from "react";
import { openGuardian } from "./guardian";
import { GuardianHead } from "./guardian-sprite";

/** Envolve uma ilustração do Guardião num botão que abre o painel de ajuda. */
export function GuardianTrigger({ label, children }: { label: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={openGuardian}
      aria-label={label}
      className="rounded-2xl transition-transform duration-(--motion-dur-3) ease-out hover-fine:-translate-y-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
    >
      {children}
    </button>
  );
}

/** O Guardião na barra superior do console (abaixo de 1024px). */
export function GuardianTopbarButton() {
  return (
    <button
      type="button"
      onClick={openGuardian}
      aria-label="Abrir a ajuda do Guardião sobre esta página"
      className="grid size-10 place-items-center rounded-full border border-border bg-surface-2 p-[2px] transition-colors duration-(--motion-dur-2) hover-fine:border-ember/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <GuardianHead diameter={34} pose="neutro" />
    </button>
  );
}
