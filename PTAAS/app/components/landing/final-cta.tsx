import Link from "next/link";

/** CTA final (âncora `#pedido`, usada por links antigos). */
export function FinalCta() {
  return (
    <section id="pedido" aria-labelledby="pedido-title" className="section-pad relative isolate overflow-hidden border-t border-border">
      <div aria-hidden="true" className="surface-heat pointer-events-none absolute inset-0 -z-10" />
      <div aria-hidden="true" className="grid-marks cta-grid pointer-events-none absolute inset-0 -z-10" />
      <div className="wrap">
        <h2 id="pedido-title" className="type-wide max-w-4xl text-[length:clamp(2rem,4.6vw,4rem)] text-fg">
          Comece pelo seu domínio.
        </h2>
        <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-fg-2">
          Crie a organização, cadastre o alvo, publique o registro de posse e peça a primeira
          varredura. Sem agente instalado e sem cartão.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link
            href="/registro"
            className="btn btn-primary glare inline-flex h-12 items-center rounded-md border border-ember bg-ember px-6 text-[15px] font-medium text-on-ember transition-transform duration-(--motion-dur-hover) hover-fine:-translate-y-px"
          >
            Criar organização
          </Link>
          <Link
            href="/docs"
            className="btn btn-outline inline-flex h-12 items-center rounded-md border border-border-strong px-5 text-[15px] font-medium text-fg transition-colors duration-(--motion-dur-2) hover-fine:border-fg-3"
          >
            Ler a documentação
          </Link>
        </div>
      </div>
    </section>
  );
}
