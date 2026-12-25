import Link from "next/link";
import { Icon } from "@/components/ui/icon";

export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="landing-section relative scroll-mt-16 border-t border-void-700 bg-void-900 px-4 md:px-5 lg:px-8"
    >
      <div className="mx-auto grid max-w-[1280px] gap-8 lg:grid-cols-12 lg:items-end lg:gap-6">
        <div className="lg:col-span-7">
          <p className="pf-eyebrow">Comece agora</p>
          <h2 id="pedido-title" className="mt-3 font-display">
            Qual domínio você quer verificar?
          </h2>
          <p className="mt-4 max-w-[46ch] text-body text-alabaster-300">
            Crie sua conta, confirme a posse do domínio e solicite o primeiro pentest
            com relatório completo em Markdown.
          </p>
        </div>
        <Link
          href="/registro"
          className="pf-primary inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-sm px-6 font-semibold sm:w-fit lg:col-span-5 lg:justify-self-end"
        >
          Criar conta
          <Icon name="arrow-right" className="size-4" strokeWidth={2} />
        </Link>
      </div>
    </section>
  );
}
