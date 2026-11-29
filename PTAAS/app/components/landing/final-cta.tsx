import Link from "next/link";

/** Fecho: uma frase, uma ação. Âncora `#pedido` usada pelo menu. */
export function FinalCta() {
  return (
    <section
      id="pedido"
      aria-labelledby="pedido-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto flex max-w-[1180px] flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h2
            id="pedido-title"
            className="max-w-2xl text-balance font-display text-[clamp(1.9rem,3.6vw,3rem)] font-semibold leading-[1.05] tracking-[-0.025em] text-alabaster-100"
          >
            Comece confirmando o seu domínio
          </h2>
          <p className="mt-4 max-w-[52ch] text-pretty text-base leading-relaxed text-alabaster-300">
            Aponte um domínio, publique o registro de posse e receba a primeira
            varredura com evidência. Sem agente instalado e sem cartão.
          </p>
        </div>
        <Link
          href="/registro"
          className="inline-flex h-12 shrink-0 items-center justify-center self-start rounded-md bg-ember px-7 text-[15px] font-medium text-on-ember transition-colors duration-(--motion-dur-2) ease-out hover-fine:bg-blood lg:self-auto"
        >
          Pedir varredura
        </Link>
      </div>
    </section>
  );
}
