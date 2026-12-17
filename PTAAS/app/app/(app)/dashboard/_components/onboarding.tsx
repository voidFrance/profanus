import type { Route } from "next";
import { PrimaryLink } from "@/app/(app)/_components/actions";

const STEPS = [
  {
    title: "Cadastrar alvo",
    body: "Informe o endereço e confira o escopo da avaliação.",
  },
  {
    title: "Provar posse",
    body: "Publique o registro TXT gerado no DNS do alvo e confirme a posse.",
  },
  {
    title: "Primeira varredura",
    body: "Depois da confirmação, a equipe agenda a varredura. Os achados aparecem aqui.",
  },
] as const;

/** Estado vazio guiado: três passos até a primeira varredura. */
export function Onboarding() {
  return (
    <section
      aria-labelledby="onboarding-title"
      className="frame frame-square px-5 py-6 sm:p-8"
    >
      <h2 id="onboarding-title" className="max-w-prose text-balance text-h2 font-semibold text-alabaster-100">
        Cadastre seu primeiro alvo
      </h2>
      <p className="mt-1.5 max-w-prose text-body leading-relaxed text-alabaster-400">
        Comece com um domínio ou endereço IP que você controla.
      </p>

      <ol className="my-6 grid divide-y divide-void-700 border-y border-void-700 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-4 py-5 lg:flex-col lg:px-5 lg:first:pl-0 lg:last:pr-0"
          >
            <span className="font-mono text-micro tabular-nums text-ember-text">
              0{index + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-body font-medium text-alabaster-100">{step.title}</span>
              <span className="mt-1 block text-body leading-relaxed text-alabaster-400">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="grid sm:block">
        <PrimaryLink href={"/assets?novo=1" as Route}>Cadastrar primeiro alvo</PrimaryLink>
      </div>
    </section>
  );
}
