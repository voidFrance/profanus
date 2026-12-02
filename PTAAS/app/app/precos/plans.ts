/**
 * Preços — fonte única da página /precos.
 *
 * A rota é pública e o build não pode depender da BD (ver docs/OPERACAO.md §5).
 * A tabela `plans` existente só guarda `code/name/price_cents/runs_per_month`;
 * não tem alvos, cadência nem retenção, por isso não serve de fonte para esta
 * grelha. Quando o modelo comercial estabilizar, estes valores migram para
 * `plans` e a página passa a lê-los no servidor.
 */

export type PlanCode = "essencial" | "continuo" | "operado" | "enterprise";

export interface Plan {
  readonly code: PlanCode;
  readonly name: string;
  readonly pitch: string;
  /** Créditos por mês; null = preço definido em contrato. */
  readonly credits: number | null;
  /** Preço de entrada; o contrato fixa o valor final. */
  readonly from?: boolean;
  readonly bullets: readonly string[];
  readonly featured: boolean;
  /** true = CTA leva ao pedido de proposta; false = cadastro self-serve. */
  readonly sales: boolean;
}

/** Taxa de conversão comercial: 1 crédito = R$ 0,75. */
export const CREDIT_BRL = 0.75;

const brl = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});
const int = new Intl.NumberFormat("pt-BR");

/** "R$ 1.425", ou null quando o preço é definido em contrato. */
export function planPriceBrl(plan: Plan): string | null {
  return plan.credits === null ? null : brl.format(plan.credits * CREDIT_BRL);
}

/** "1.900", ou null quando o preço é definido em contrato. */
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
    credits: 1900,
    bullets: [
      "5 alvos",
      "varredura semanal",
      "retenção de 90 dias",
      "relatório em .md por varredura",
    ],
    featured: false,
    sales: true,
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "A superfície não para. A verificação também não.",
    credits: 4900,
    bullets: [
      "25 alvos",
      "varredura diária",
      "retenção de 180 dias",
      "resposta ativa no seu edge",
    ],
    featured: true,
    sales: false,
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Um operador dedicado revisa os críticos e acompanha a correção.",
    credits: 9800,
    from: true,
    bullets: [
      "100 alvos",
      "varredura a cada 6 horas",
      "retenção de 365 dias",
      "operador dedicado",
    ],
    featured: false,
    sales: true,
  },
  {
    code: "enterprise",
    name: "Enterprise",
    pitch:
      "Superfície grande, regras próprias. Escopo e SLA desenhados com você.",
    credits: null,
    bullets: [
      "alvos sem teto",
      "cadência definida em contrato",
      "retenção sob medida",
      "canal direto com o operador",
    ],
    featured: false,
    sales: true,
  },
];
