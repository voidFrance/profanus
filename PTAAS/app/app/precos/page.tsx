import type { Metadata } from "next";
import Link from "next/link";
import { SiteShell } from "./_components/site-shell";
import { publicBaseUrl } from "./_components/base-url";
import { PLANS } from "./plans";

export const metadata: Metadata = {
  metadataBase: publicBaseUrl(),
  title: "Preços",
  description:
    "Três regimes de verificação contínua: Essencial, Contínuo e Operado. Alvos, cadência e retenção de evidência. Preços em BRL, sob proposta comercial.",
  alternates: { canonical: "/precos" },
  openGraph: {
    title: "Preços · Profanus",
    description:
      "Essencial, Contínuo e Operado: alvos, cadência e retenção de evidência. Preços em BRL, sob proposta.",
    url: "/precos",
  },
};

export default function PrecosPage() {
  return (
    <SiteShell current="precos">
      <section
        aria-labelledby="precos-title"
        className="relative overflow-hidden border-b border-void-800"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 surface-heat"
        />
        <div className="relative mx-auto max-w-[1080px] px-6 pb-14 pt-32 sm:pb-20 sm:pt-36">
          <h1
            id="precos-title"
            className="max-w-3xl text-balance text-[clamp(2.6rem,5.4vw,4.6rem)] font-medium leading-[1.02] tracking-[-0.035em] text-alabaster-100"
          >
            Planos.
            <span className="mt-1 block font-serif text-[0.95em] font-semibold italic leading-[1.02] text-ember-hot">
              Contínuo, não trimestral.
            </span>
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-alabaster-300">
            Proposta comercial em BRL, activada depois da posse validada.
          </p>
        </div>
      </section>

      <section aria-labelledby="planos-title" className="paper">
        <div className="mx-auto max-w-[1080px] px-6 py-14 sm:py-16">
          <h2 id="planos-title" className="sr-only">
            Planos
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-paper-ink-2">
            Todos os planos incluem posse comprovada, evidência selada com
            SHA-256 e relatório .md por varredura.
          </p>

          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {PLANS.map((plan) => (
              <article
                key={plan.code}
                className={[
                  "flex flex-col rounded-xl border bg-paper-100 p-6",
                  plan.featured ? "border-ember" : "border-paper-200",
                ].join(" ")}
              >
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-paper-ink-2">
                    {plan.name}
                  </h3>
                  {plan.featured ? (
                    <span className="shrink-0 rounded-sm border border-ember/50 px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-blood">
                      Recomendado
                    </span>
                  ) : null}
                </div>

                <p className="mt-4 text-[13.5px] leading-relaxed text-paper-ink-2">
                  {plan.pitch}
                </p>

                <div className="mt-5">
                  <p className="h-3.5 font-mono text-[10px] uppercase tracking-[0.14em] text-paper-ink-2">
                    {plan.from ? "a partir de" : null}
                  </p>
                  <p className="mt-1 text-[2rem] font-medium leading-none tracking-[-0.03em] text-paper-ink tabular-nums">
                    {plan.price}
                    <span className="ml-1.5 font-mono text-xs font-normal tracking-normal text-paper-ink-2">
                      {plan.period}
                    </span>
                  </p>
                </div>

                <ul className="mt-6 flex flex-col gap-2.5 border-t border-paper-200 py-5">
                  {plan.bullets.map((item) => (
                    <li
                      key={item}
                      className="flex gap-2.5 text-[13.5px] leading-relaxed text-paper-ink-2"
                    >
                      <span
                        aria-hidden="true"
                        className="mt-[7px] block size-[5px] shrink-0 rounded-full bg-ember"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  href="/#pedido"
                  className={[
                    "mt-auto inline-flex h-11 items-center justify-center rounded-md px-4 text-[13.5px] font-medium",
                    "transition-[transform,background-color,border-color,color] duration-(--motion-dur-hover) ease-out",
                    plan.featured
                      ? "glare border border-blood bg-ember text-on-ember hover-fine:-translate-y-px active:translate-y-0"
                      : "border border-paper-200 text-paper-ink hover-fine:border-paper-ink",
                  ].join(" ")}
                >
                  Pedir proposta
                </Link>
              </article>
            ))}
          </div>

          <p className="mt-10 max-w-3xl border-t border-paper-200 pt-6 text-[13px] leading-relaxed text-paper-ink-2">
            Os valores são uma proposta comercial em BRL, por mês e sem
            impostos. Não há checkout, cobrança nem Pix nesta página; o
            contrato define alvos, janela de resposta e SLA.
          </p>
        </div>
      </section>
    </SiteShell>
  );
}
