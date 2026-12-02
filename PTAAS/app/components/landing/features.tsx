import type { CSSProperties } from "react";
import { SectionShell } from "@/components/landing/section-shell";
import { BentoCard, BentoGrid } from "@/components/vendor/bento-grid";
import { KevFeed } from "@/components/landing/kev-feed";

const ICON_BASE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "square",
  strokeLinejoin: "miter",
} as const;

/* Ícones próprios, traço 1.5 e cap quadrado: a linha do sistema é reta. */
function RunsIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON_BASE} className={className} aria-hidden="true">
      <path d="M5 3v18" />
      <path d="M5 4h12l-2.5 4L17 12H5" />
    </svg>
  );
}

function FindingsIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON_BASE} className={className} aria-hidden="true">
      <path d="M12 3 21.5 20h-19L12 3Z" />
      <path d="M12 10v4" />
      <path d="M12 16.5v1" />
    </svg>
  );
}

function AssetsIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON_BASE} className={className} aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" />
      <path d="M3.5 12h17M12 3.5v17" />
    </svg>
  );
}

function CreditsIcon({ className }: { className?: string }) {
  return (
    <svg {...ICON_BASE} className={className} aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5v9" />
      <path d="M14.5 9.5h-3.25a1.25 1.25 0 0 0 0 2.5h1.5a1.25 1.25 0 0 1 0 2.5H9.5" />
    </svg>
  );
}

/* Elementos decorativos em cor de token. Sem imagem de stock, sem animação. */
function RunsVisual() {
  return (
    <div className="flex h-8 items-end gap-1">
      <span className="h-2 w-3 bg-void-600" />
      <span className="h-4 w-3 bg-void-600" />
      <span className="h-6 w-3 bg-void-600" />
      <span className="h-8 w-3 bg-ember" />
    </div>
  );
}

function FindingsVisual() {
  return (
    <div className="flex flex-col gap-2">
      <span className="h-1 w-full bg-sev-critical" />
      <span className="h-1 w-3/5 bg-sev-high" />
      <span className="h-1 w-2/5 bg-sev-medium" />
    </div>
  );
}

function AssetsVisual() {
  return (
    <div className="grid w-fit grid-cols-4 gap-1">
      {Array.from({ length: 8 }, (_, i) => (
        <span key={i} className={`size-2 ${i < 3 ? "bg-ok" : "bg-void-700"}`} />
      ))}
    </div>
  );
}

function CreditsVisual() {
  return (
    <div className="h-2 w-full bg-void-700">
      <span className="block h-full w-3/5 bg-alabaster-300" />
    </div>
  );
}

const CARDS = [
  {
    name: "Varreduras",
    description:
      "Cada varredura tem escopo, janela e registro próprio. Nada roda fora do que foi autorizado.",
    proof: "Prova: escopo e janela gravados antes do primeiro pacote",
    Icon: RunsIcon,
    visual: <RunsVisual />,
  },
  {
    name: "Achados",
    description:
      "Cada achado sai com severidade, rota afetada e passos para reproduzir. Nada de alerta genérico de scanner.",
    proof: "Prova: requisição e resposta anexadas ao achado",
    Icon: FindingsIcon,
    visual: <FindingsVisual />,
  },
  {
    name: "Alvos",
    description:
      "Domínios, subdomínios e endpoints entram no inventário só depois da prova de posse, nunca antes.",
    proof: "Prova: DNS TXT, arquivo .well-known ou e-mail do domínio",
    Icon: AssetsIcon,
    visual: <AssetsVisual />,
  },
  {
    name: "Créditos",
    description:
      "Cobrança em créditos, debitados por varredura conforme o perfil contratado. Sem mensalidade escondida.",
    proof: "Prova: cada débito aponta para o run que o gerou",
    Icon: CreditsIcon,
    visual: <CreditsVisual />,
  },
] as const;

export function Features() {
  return (
    <SectionShell
      id="recursos"
      titleId="recursos-title"
      className="border-t border-void-700"
    >
      <h2
        id="recursos-title"
        data-reveal
        style={{ "--d": 1 } as CSSProperties}
        className="max-w-3xl text-balance font-display text-h2 font-bold uppercase text-alabaster-100"
      >
        Cada execução deixa quatro registros.
        <span className="block text-ember-text">Ligados entre si.</span>
      </h2>
      <p
        data-reveal
        style={{ "--d": 2 } as CSSProperties}
        className="mt-5 max-w-2xl text-pretty text-body text-alabaster-300"
      >
        Runs, achados, ativos e créditos apontam uns para os outros: do escopo
        autorizado ao relatório selado.
      </p>
      <BentoGrid className="mt-8">
        {CARDS.map((card) => (
          <BentoCard
            key={card.name}
            name={card.name}
            description={card.description}
            proof={card.proof}
            Icon={card.Icon}
            visual={card.visual}
          />
        ))}
        <KevFeed className="md:col-span-2" />
      </BentoGrid>
    </SectionShell>
  );
}
