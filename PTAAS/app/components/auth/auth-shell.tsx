import type { ReactNode } from "react";
import Link from "next/link";
import { PublicFooter } from "./public-footer";
import { BrandMark, BrandWord } from "@/components/site/nav-dock";
import { GuardianHalo } from "@/components/guardian/guardian-halo";
import { GuardianSprite } from "@/components/guardian/guardian-sprite";
import { Guardian } from "@/components/guardian/guardian";
import { GuardianTrigger } from "@/components/guardian/guardian-trigger";
import type { GuardianPose } from "@/components/guardian/guardian-runtime";

interface AuthShellProps {
  children: ReactNode;
  /** Pose do Guardião no painel da marca (desktop). */
  pose?: GuardianPose | undefined;
}

const FACTS = [
  "Só testamos domínios e IPs com posse comprovada.",
  "Testes somente leitura, com taxa limitada.",
  "Cada achado traz pedido, resposta e hash SHA‑256.",
] as const;

/**
 * Moldura dos ecrãs de entrada. Desktop: painel da marca com o Guardião à
 * esquerda e o formulário à direita. Mobile: só a marca e o formulário; a
 * ajuda fica no lançador do Guardião.
 */
export function AuthShell({ children, pose = "apresentar" }: AuthShellProps) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-bg text-fg">
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <aside
          aria-label="Profanus"
          className="relative hidden overflow-hidden border-r border-border lg:flex lg:flex-col lg:justify-between lg:p-12"
        >
          <div aria-hidden="true" className="grid-marks pointer-events-none absolute inset-0 -z-10 opacity-80" />
          <div aria-hidden="true" className="surface-heat pointer-events-none absolute inset-0 -z-10" />
          <Link href="/" aria-label="Profanus, início" className="inline-flex w-fit items-center gap-2.5">
            <BrandMark />
            <BrandWord />
          </Link>

          <div className="relative mx-auto my-8 grid place-items-center">
            <GuardianHalo className="pointer-events-none absolute left-1/2 top-[-34px] w-[400px] -translate-x-1/2" />
            <GuardianTrigger label="Abrir a ajuda do Guardião sobre esta página">
              <GuardianSprite size={340} pose={pose} />
            </GuardianTrigger>
          </div>

          <ul className="flex flex-col gap-2.5">
            {FACTS.map((fact) => (
              <li key={fact} className="flex gap-3 text-[14.5px] leading-relaxed text-fg-2">
                <span aria-hidden="true" className="mt-[9px] size-[5px] shrink-0 rounded-full bg-ember" />
                {fact}
              </li>
            ))}
          </ul>
        </aside>

        <main id="conteudo" className="flex items-center justify-center px-4 py-12 sm:px-8 sm:py-16">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>
      </div>
      <PublicFooter />
      <Guardian layout="public" launcherClassName="lg:hidden" />
    </div>
  );
}

/** Marca compacta no topo do formulário (só abaixo de 1024px). */
export function AuthBrand() {
  return (
    <Link href="/" aria-label="Profanus, início" className="mb-8 inline-flex items-center gap-2.5 lg:hidden">
      <BrandMark />
      <BrandWord />
    </Link>
  );
}
