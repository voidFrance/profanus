/**
 * Preços — fonte única da página /precos.
 *
 * A rota é pública e o build não pode depender da BD (ver docs/OPERACAO.md §5).
 * A tabela `plans` existente só guarda `code/name/price_cents/runs_per_month`;
 * não tem alvos, cadência nem retenção, por isso não serve de fonte para esta
 * grelha. Quando o modelo comercial estabilizar, estes valores migram para
 * `plans` e a página passa a lê-los no servidor.
 */

import { salesWhatsappHref } from "@/lib/sales";

export type PlanCode = "essencial" | "continuo" | "operado" | "enterprise";

export interface Plan {
  readonly code: PlanCode;
  readonly name: string;
  readonly pitch: string;
  /** Créditos por mês; null = preço definido em contrato. */
  readonly credits: number | null;
  /** Preço mensal em reais; null = preço definido em contrato. */
  readonly priceBrl: number | null;
  /** Preço de entrada; o contrato fixa o valor final. */
  readonly from?: boolean;
  readonly bullets: readonly string[];
  readonly featured: boolean;
  /** signup = cadastro self-serve; buy = compra pelo WhatsApp; sales = pedido de proposta. */
  readonly cta: "signup" | "buy" | "sales";
}

export interface PlanCta {
  readonly label: string;
  readonly href: "/registro" | `/precos?plano=${PlanCode}#proposta` | `https://${string}`;
  /** true = abre o WhatsApp em nova aba. */
  readonly external: boolean;
}

export function planCta(plan: Plan): PlanCta {
  switch (plan.cta) {
    case "signup":
      return { label: "Criar conta", href: "/registro", external: false };
    case "sales":
      return {
        label: "Falar com vendas",
        href: `/precos?plano=${plan.code}#proposta`,
        external: false,
      };
    case "buy": {
      const price = planPriceBrl(plan);
      return {
        label: "Comprar agora",
        href: salesWhatsappHref(
          `Olá, quero comprar o plano ${plan.name}${price ? ` (${plan.from ? "a partir de " : ""}${price}/mês)` : ""}.`,
        ),
        external: true,
      };
    }
  }
}

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const int = new Intl.NumberFormat("pt-BR");

/** "R$ 250", ou null quando o preço é definido em contrato. */
export function planPriceBrl(plan: Plan): string | null {
  return plan.priceBrl === null ? null : brl.format(plan.priceBrl);
}

/** "340", ou null quando o preço é definido em contrato. */
export function planCreditCount(plan: Plan): string | null {
  return plan.credits === null ? null : int.format(plan.credits);
}

export function isPlanCode(value: string | null): value is PlanCode {
  return PLANS.some((plan) => plan.code === value);
}

export const PLANS: readonly Plan[] = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Superfície pequena e conhecida, verificada toda a semana.",
    credits: 340,
    priceBrl: 250,
    bullets: [
      "5 alvos",
      "varredura semanal",
      "retenção de 90 dias",
      "relatório em .md por varredura",
    ],
    featured: false,
    cta: "buy",
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "A superfície não para. A verificação também não.",
    credits: 900,
    priceBrl: 650,
    bullets: [
      "20 alvos",
      "varredura diária",
      "retenção de 180 dias",
      "resposta ativa no seu edge",
    ],
    featured: true,
    cta: "signup",
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Um operador dedicado revisa os críticos e acompanha a correção.",
    credits: 2600,
    priceBrl: 1850,
    from: true,
    bullets: [
      "100 alvos",
      "varredura a cada 6 horas",
      "retenção de 365 dias",
      "operador dedicado",
    ],
    featured: false,
    cta: "buy",
  },
  {
    code: "enterprise",
    name: "Enterprise",
    pitch:
      "Superfície grande, regras próprias. Escopo e SLA desenhados com você.",
    credits: null,
    priceBrl: null,
    bullets: [
      "alvos sem teto",
      "cadência definida em contrato",
      "retenção sob medida",
      "canal direto com o operador",
    ],
    featured: false,
    cta: "sales",
  },
];
