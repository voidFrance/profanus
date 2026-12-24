/**
 * Planos — fonte única de preços, créditos e CTAs da landing, de /precos,
 * do JSON-LD e do /llms.txt.
 *
 * A rota é pública e o build não pode depender da BD (ver docs/OPERACAO.md §5).
 * A tabela `plans` existente só guarda `code/name/price_cents/runs_per_month`;
 * não tem alvos, cadência nem retenção, por isso não serve de fonte para esta
 * grelha. Quando o modelo comercial estabilizar, estes valores migram para
 * `plans` e a página passa a lê-los no servidor.
 */

export type PlanCode = "essencial" | "continuo" | "operado" | "enterprise";
export type BillingPeriod = "mensal" | "anual";

export interface Plan {
  readonly code: PlanCode;
  readonly name: string;
  readonly pitch: string;
  /** Créditos por mês; null = sem cota pública. */
  readonly credits: number | null;
  /** Preço mensal em reais; null = sob consulta. */
  readonly priceBrl: number | null;
  /** Preço anual em reais; null = sem cobrança anual. */
  readonly annualPriceBrl: number | null;
  /** Piso comercial mensal para planos sob consulta. */
  readonly startingPriceBrl?: number;
  /** Piso comercial anual para planos sob consulta. */
  readonly annualStartingPriceBrl?: number;
  readonly bullets: readonly string[];
  readonly featured: boolean;
  /** signup = cadastro self-serve; sales = pedido de proposta (só sem preço fixo). */
  readonly cta: "signup" | "sales";
}

export interface PlanCta {
  readonly label: string;
  readonly href:
    | "/registro"
    | `/precos?plano=${PlanCode}&periodo=${BillingPeriod}#proposta`;
}

export function planCta(
  plan: Plan,
  period: BillingPeriod = "mensal",
): PlanCta {
  switch (plan.cta) {
    case "signup":
      // O cadastro ainda não recebe o plano escolhido; mantém o destino atual.
      return { label: `Quero o ${plan.name}`, href: "/registro" };
    case "sales":
      return {
        label: "Falar com vendas",
        href: `/precos?plano=${plan.code}&periodo=${period}#proposta`,
      };
  }
}

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const brlCents = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const int = new Intl.NumberFormat("pt-BR");

/** Preço do período, sem sufixo: "R$ 99" ou "R$ 990"; null quando sob consulta. */
export function planPriceBrl(
  plan: Plan,
  period: BillingPeriod = "mensal",
): string | null {
  const price = period === "anual" ? plan.annualPriceBrl : plan.priceBrl;
  return price === null ? null : brl.format(price);
}

/** Linha completa de preço exibida no card e no resumo para LLMs. */
export function planPriceLabel(
  plan: Plan,
  period: BillingPeriod = "mensal",
): string {
  const starting =
    period === "anual" && plan.annualStartingPriceBrl !== undefined
      ? plan.annualStartingPriceBrl
      : plan.startingPriceBrl;
  if (starting !== undefined) {
    const unit =
      period === "anual" && plan.annualStartingPriceBrl !== undefined
        ? "ano"
        : "mês";
    return `a partir de ${brl.format(starting)}/${unit} · escopo e SLA em contrato`;
  }
  const price = planPriceBrl(plan, period);
  if (price === null) return "escopo e SLA em contrato";
  return `${price}/${period === "anual" ? "ano" : "mês"}`;
}

/** Equivalente mensal do plano anual: "R$ 82,50/mês"; null sem cobrança anual. */
export function planAnnualEquivalentBrl(plan: Plan): string | null {
  return plan.annualPriceBrl === null
    ? null
    : `${brlCents.format(plan.annualPriceBrl / 12)}/mês`;
}

/** "340", ou null quando não há cota pública. */
export function planCreditCount(plan: Plan): string | null {
  return plan.credits === null ? null : int.format(plan.credits);
}

/** Cupom da loja na AbacatePay. 35% no preço do plano e no pacote de créditos. */
export const PLAN_COUPON = { code: "30PROFANUS", percent: 35 } as const;

function applyCoupon(reais: number): number {
  return Math.round((reais * (100 - PLAN_COUPON.percent)) ) / 100;
}

/** Preço do período com o cupom. Enterprise usa o piso. */
export function planCouponPriceLabel(
  plan: Plan,
  period: BillingPeriod = "mensal",
): string {
  const starting =
    period === "anual" && plan.annualStartingPriceBrl !== undefined
      ? plan.annualStartingPriceBrl
      : plan.startingPriceBrl;
  if (starting !== undefined) {
    const unit =
      period === "anual" && plan.annualStartingPriceBrl !== undefined ? "ano" : "mês";
    return `Com ${PLAN_COUPON.code}, a partir de ${brlCents.format(applyCoupon(starting))}/${unit}`;
  }
  const price = period === "anual" ? plan.annualPriceBrl : plan.priceBrl;
  const unit = period === "anual" ? "ano" : "mês";
  return `Com ${PLAN_COUPON.code}, ${brlCents.format(applyCoupon(price ?? 0))}/${unit}`;
}

/** Uma rodada, fora da mensalidade. O pacote de 50 créditos paga uma. */
export const AVULSO_CREDITS = 50;

export function avulsoCreditLine(): string {
  return `Teste avulso · ${int.format(AVULSO_CREDITS)} créditos`;
}

export function isPlanCode(value: string | null): value is PlanCode {
  return PLANS.some((plan) => plan.code === value);
}

export function isBillingPeriod(value: string | null): value is BillingPeriod {
  return value === "mensal" || value === "anual";
}

export const PLANS: readonly Plan[] = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Superfície pequena e conhecida, verificada toda a semana.",
    credits: 340,
    priceBrl: 99,
    annualPriceBrl: 990,
    bullets: [
      "5 alvos",
      "varredura semanal",
      "retenção de 90 dias",
      "relatório em .md por varredura",
    ],
    featured: false,
    cta: "signup",
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "A superfície não para. A verificação também não.",
    credits: 900,
    priceBrl: 199,
    annualPriceBrl: 1990,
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
    priceBrl: 899,
    annualPriceBrl: 8990,
    bullets: [
      "100 alvos",
      "varredura a cada 6 horas",
      "retenção de 365 dias",
      "operador dedicado",
    ],
    featured: false,
    cta: "signup",
  },
  {
    code: "enterprise",
    name: "Enterprise",
    pitch:
      "Superfície grande, regras próprias. Escopo e SLA desenhados com você.",
    credits: null,
    priceBrl: null,
    annualPriceBrl: null,
    startingPriceBrl: 2500,
    annualStartingPriceBrl: 25000,
    bullets: [
      "alvos sem limite",
      "cadência definida em contrato",
      "retenção sob medida",
      "canal direto com o operador",
    ],
    featured: false,
    cta: "sales",
  },
];
