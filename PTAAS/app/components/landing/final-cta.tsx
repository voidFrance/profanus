import Link from "next/link";

export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="landing-section relative scroll-mt-16 border-t border-void-700 px-4 md:px-5 lg:px-8"
    >
      <div className="mx-auto grid max-w-[1280px] gap-8 lg:grid-cols-12 lg:items-end lg:gap-6">
        <div className="lg:col-span-7">
          <h2 id="pedido-title" className="font-display">Qual domínio você quer verificar?</h2>
          <p className="mt-5 max-w-[46ch] text-alabaster-300">
            Crie sua conta para solicitar o primeiro pentest e consultar o relatório com sua equipe.
          </p>
        </div>
        <Link href="/registro" className="pf-primary inline-flex min-h-13 w-fit items-center px-5 lg:col-span-5 lg:justify-self-end">
          Criar conta
        </Link>
      </div>
    </section>
  );
}
