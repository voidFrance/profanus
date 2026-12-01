import type { Route } from "next";
import { PrimaryLink } from "@/app/(app)/_components/actions";

const STEPS = [
  {
    title: "Cadastrar alvo",
    body: "Indique o domínio ou o endereço IP que está autorizado a testar.",
  },
  {
    title: "Provar posse",
    body: "Publique o registro TXT gerado no DNS do alvo e confirme a posse.",
  },
  {
    title: "Primeira varredura",
    body: "Disponível depois de confirmar a posse. Os achados aparecem aqui.",
  },
] as const;

/** Estado vazio guiado: três passos até à primeira varredura. */
export function Onboarding() {
  return (
    <section
      aria-labelledby="onboarding-title"
      className="border border-dashed border-line-ui bg-void-900 px-5 py-8 sm:px-8"
    >
      <h2 id="onboarding-title" className="text-h3 font-semibold text-alabaster-100">
        A superfície está vazia
      </h2>
      <p className="mt-1.5 max-w-prose text-body leading-relaxed text-alabaster-400">
        Três passos até à primeira varredura. Nada é testado antes da prova de posse.
      </p>

      <ol className="mt-6 grid gap-3 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="flex gap-3 border border-void-700 bg-void-850 p-4"
          >
            <span className="font-mono text-micro tabular-nums text-ember">
              0{index + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-body font-medium text-alabaster-100">{step.title}</span>
              <span className="mt-1 block text-micro leading-relaxed text-alabaster-400">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-6">
        <PrimaryLink href={"/assets?novo=1" as Route}>Novo alvo</PrimaryLink>
      </div>
    </section>
  );
}
