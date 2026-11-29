"use client";

import { Reveal } from "@/components/landing/motion-primitives";
import { DrawMark, SplitWords } from "@/components/landing/motion-kit";
import { AnimatedIcon } from "@/components/ui/animated-icon";

const TESTED = [
  { text: "Superfície HTTP, rotas e parâmetros documentados.", icon: "search" },
  { text: "Autenticação, sessão e autorização entre organizações.", icon: "shield" },
  { text: "Injeção e parsing: SQL, comandos, templates e XML.", icon: "alert" },
  { text: "Lógica de negócio, idempotência e corridas.", icon: "link" },
  { text: "Dependências expostas e configuração de borda.", icon: "cloud" },
] as const;

const EXCLUDED = [
  "Engenharia social, phishing e acesso físico.",
  "Exploração destrutiva, negação de serviço e força bruta sustentada.",
  "Engenharia reversa de binários, aplicativos móveis e firmware.",
  "Redes internas e qualquer alvo sem posse comprovada.",
] as const;

/** Cobertura e limites na única secção em papel da página. */
export function Coverage() {
  return (
    <section
      id="cobertura"
      aria-labelledby="cobertura-title"
      className="landing-section paper px-5 sm:px-6"
    >
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            id="cobertura-title"
            className="max-w-3xl text-balance text-h2 font-semibold text-paper-ink"
          >
            <SplitWords
              segments={[
                { text: "O que testamos." },
                {
                  text: "E o que fica de fora.",
                  className: "font-serif font-semibold italic text-blood",
                },
              ]}
            />
          </h2>
          <p className="mt-5 max-w-2xl text-pretty text-base leading-relaxed text-paper-ink-2">
            A varredura cobre o que pode ser verificado sem escrever no seu
            sistema. Se um teste exigir efeito colateral, ele não roda.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-10 md:grid-cols-2 md:gap-16">
          <Reveal delay={0.08}>
            <div className="border-t border-paper-200 pt-5">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-blood">
                Entra na varredura
              </h3>
              <ul className="mt-5 space-y-3.5">
                {TESTED.map((item, i) => (
                  <li key={item.text} className="flex gap-3 text-[15px] leading-relaxed">
                    <AnimatedIcon name={item.icon} delay={150 + i * 140} className="mt-[0.15em] size-5 shrink-0 text-blood" />
                    <span className="text-paper-ink">{item.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>

          <Reveal delay={0.16}>
            <div className="border-t border-paper-200 pt-5">
              <h3 className="font-mono text-[10px] uppercase tracking-[0.16em] text-paper-ink-2">
                Fica de fora
              </h3>
              <ul className="mt-5 space-y-3.5">
                {EXCLUDED.map((item, i) => (
                  <li key={item} className="flex gap-3 text-[15px] leading-relaxed">
                    <DrawMark kind="cross" delay={300 + i * 110} className="mt-[0.3em] size-4 shrink-0 text-paper-ink-2/70" />
                    <span className="text-paper-ink-2">{item}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-6 border-t border-paper-200 pt-4 font-mono text-[10px] leading-relaxed tracking-[0.02em] text-paper-ink-2">
                Sem varredura destrutiva, sem credential stuffing, sem
                post-exploitation fora do escopo autorizado.
              </p>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
