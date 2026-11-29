import { ProfanusAttack } from "@/components/profanus-attack";

/** A defesa ativa do plano Operado, contada em ASCII. Clicar recomeça. */
export function AttackSection() {
  return (
    <section
      id="ataque"
      aria-labelledby="ataque-title"
      className="landing-section border-t border-void-700/60 px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <div className="grid gap-4 lg:grid-cols-[1fr_1fr] lg:items-end lg:gap-16">
          <h2
            id="ataque-title"
            className="font-display text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.08] tracking-[-0.025em] text-alabaster-100"
          >
            E quando o ataque é de verdade
          </h2>
          <p className="max-w-[52ch] text-pretty text-base leading-relaxed text-alabaster-300">
            No plano Operado, o Profanus fica de guarda no seu edge. Ele bloqueia
            a tentativa e entrega o relatório com a prova, como o de cima.
          </p>
        </div>
        <div className="mt-10 overflow-hidden rounded-[10px] border border-void-700 bg-void-950">
          <ProfanusAttack className="h-[clamp(320px,40vw,500px)] w-full" />
        </div>
      </div>
    </section>
  );
}
