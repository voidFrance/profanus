/**
 * Preços — fonte única da página /precos.
 *
 * A rota é pública e o build não pode depender da BD (ver docs/OPERACAO.md §5).
 * A tabela `plans` existente só guarda `code/name/price_cents/runs_per_month`;
 * não tem alvos, cadência nem retenção, por isso não serve de fonte para esta
 * grelha. Quando o modelo comercial estabilizar, estes valores migram para
 * `plans` e a página passa a lê-los no servidor.
 */

export type PlanCode = "essencial" | "continuo" | "operado";

export interface Plan {
  readonly code: PlanCode;
  readonly name: string;
  readonly pitch: string;
  readonly price: string;
  readonly period: string;
  /** Preço de entrada; o contrato fixa o valor final. */
  readonly from?: boolean;
  readonly bullets: readonly string[];
  readonly featured: boolean;
}

export const PLANS: readonly Plan[] = [
  {
    code: "essencial",
    name: "Essencial",
    pitch: "Superfície pequena e conhecida, verificada toda a semana.",
    price: "1.900",
    period: "créditos/mês",
    bullets: [
      "5 alvos",
      "varredura semanal",
      "retenção de 90 dias",
      "relatório em .md por varredura",
    ],
    featured: false,
  },
  {
    code: "continuo",
    name: "Contínuo",
    pitch: "A superfície não pára. A verificação também não.",
    price: "4.900",
    period: "créditos/mês",
    bullets: [
      "25 alvos",
      "varredura diária",
      "retenção de 180 dias",
      "resposta ativa no seu edge",
    ],
    featured: true,
  },
  {
    code: "operado",
    name: "Operado",
    pitch: "Um operador dedicado revisa os críticos e acompanha a correção.",
    price: "9.800",
    period: "créditos/mês",
    from: true,
    bullets: [
      "100 alvos",
      "varredura a cada 6 horas",
      "retenção de 365 dias",
      "operador dedicado",
    ],
    featured: false,
  },
];
