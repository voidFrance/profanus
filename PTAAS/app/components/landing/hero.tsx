import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { ProofInspector } from "./proof-inspector";

export function Hero() {
  return (
    <section className="pf-hero" aria-labelledby="intro">
      <div className="pf-hero-grid">
        <div className="pf-intro">
          <p className="pf-eyebrow">Pentest contínuo · Sites e APIs</p>
          <h1 id="intro">
            Cada falha,<br />uma prova<span>.</span>
          </h1>
          <p className="pf-lead">
            Encontre vulnerabilidades reais antes que virem incidente. Cada achado
            sai com requisição, resposta redigida, hash SHA-256 e correção priorizada.
          </p>
          <div className="pf-actions">
            <Link href="/registro" className="pf-primary">
              Criar conta
              <Icon name="arrow-right" className="size-4" strokeWidth={2} />
            </Link>
            <a href="#relatorio" className="pf-secondary">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <path d="M5 2.5h9L19.5 8v13.5H5zM14 2.5V8h5.5M8.5 12h7.5m-7.5 4h5" />
              </svg>
              Ver relatório
            </a>
          </div>
          <ul className="pf-proof" aria-label="O que está incluído">
            <li>Posse verificada</li>
            <li>Evidência SHA-256</li>
            <li>Relatório em Markdown</li>
          </ul>
          <p className="pf-authorization">
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.65"
              aria-hidden="true"
            >
              <path d="M12 2.5c2.9 2 5.6 2.5 8 3v6c0 4.4-3 7.5-8 10-5-2.5-8-5.6-8-10v-6c2.4-.5 5.1-1 8-3Z" />
              <path d="m8.5 11.5 2.5 2.4 4.7-4.8" />
            </svg>
            Nenhum teste começa sem confirmação de posse do domínio.
          </p>
        </div>

        <ProofInspector />
      </div>
    </section>
  );
}

const steps = [
  {
    index: "01",
    tag: "CONTA",
    title: "Crie sua conta",
    copy: "Escolha um plano de acordo com o número de sites e APIs e a frequência de verificação.",
  },
  {
    index: "02",
    tag: "ESCOPO",
    title: "Confirme o domínio",
    copy: "Comprove que você controla o domínio via DNS. Só depois dessa confirmação o pentest é liberado.",
  },
  {
    index: "03",
    tag: "ENTREGA",
    title: "Priorize as correções",
    copy: "Use a gravidade, as evidências seladas e o passo a passo do relatório para corrigir o que importa primeiro.",
  },
] as const;

export function Process() {
  return (
    <section
      id="como-funciona"
      className="pf-process landing-section"
      aria-labelledby="processo-title"
    >
      <div>
        <div className="pf-process-head">
          <p className="pf-eyebrow">Fluxo de trabalho</p>
          <h2 id="processo-title" data-reveal>
            Do domínio à correção em três etapas
          </h2>
        </div>
        <ol>
          {steps.map(({ index, tag, title, copy }) => (
            <li key={title}>
              <div className="pf-step-meta" aria-hidden="true">
                <span className="pf-step-index">{index}</span>
                <span className="pf-step-tag">{tag}</span>
              </div>
              <h3>{title}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
