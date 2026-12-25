import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLANS,
  isBillingPeriod,
  AVULSO_CREDITS,
  avulsoCreditLine,
  CREDIT_RUN_COSTS,
  CREDIT_RUN_PROFILES,
  planCreditYield,
  planCouponPriceLabel,
  planAnnualEquivalentBrl,
  planCta,
  planPriceBrl,
  planPriceLabel,
  type PlanCode,
} from "../app/precos/plans.ts";

function plan(code: PlanCode) {
  const found = PLANS.find((item) => item.code === code);
  assert.ok(found, `plano ausente: ${code}`);
  return found;
}

function plain(value: string | null): string | null {
  return value === null ? null : value.replace(/\u00a0/g, " ");
}

test("preços mensais: Essencial 99, Contínuo 199, Operado 899 sem 'a partir de'", () => {
  assert.equal(plain(planPriceBrl(plan("essencial"))), "R$ 99");
  assert.equal(plain(planPriceBrl(plan("continuo"))), "R$ 199");
  assert.equal(plain(planPriceBrl(plan("operado"))), "R$ 899");
  assert.equal(plain(planPriceLabel(plan("operado"))), "R$ 899/mês");
  assert.doesNotMatch(plain(planPriceLabel(plan("operado"))) ?? "", /a partir de/);
});

test("preços anuais e equivalentes mensais usam os valores aprovados", () => {
  const expected = {
    essencial: [990, "R$ 82,50/mês"],
    continuo: [1990, "R$ 165,83/mês"],
    operado: [8990, "R$ 749,17/mês"],
  } as const;

  for (const [code, [annual, equivalent]] of Object.entries(expected)) {
    const current = plan(code as PlanCode);
    assert.equal(plain(planPriceBrl(current, "anual")), `R$ ${annual.toLocaleString("pt-BR")}`);
    assert.equal(
      plain(planPriceLabel(current, "anual")),
      `R$ ${annual.toLocaleString("pt-BR")}/ano`,
    );
    assert.equal(plain(planAnnualEquivalentBrl(current)), equivalent);
  }
});

test("Enterprise mantém sob consulta e informa o piso nos dois períodos", () => {
  const enterprise = plan("enterprise");
  assert.equal(enterprise.priceBrl, null);
  assert.equal(enterprise.annualPriceBrl, null);
  assert.equal(
    plain(planPriceLabel(enterprise, "mensal")),
    "a partir de R$ 2.500/mês · escopo e SLA em contrato",
  );
  assert.equal(
    plain(planPriceLabel(enterprise, "anual")),
    "a partir de R$ 25.000/ano · escopo e SLA em contrato",
  );
});

test("30PROFANUS tira 35% de cada plano, inclusive o piso do Enterprise", () => {
  assert.equal(plain(planCouponPriceLabel(plan("essencial"), "mensal")), "Com 30PROFANUS, R$ 64,35/mês");
  assert.equal(plain(planCouponPriceLabel(plan("essencial"), "anual")), "Com 30PROFANUS, R$ 643,50/ano");
  assert.equal(plain(planCouponPriceLabel(plan("continuo"), "mensal")), "Com 30PROFANUS, R$ 129,35/mês");
  assert.equal(plain(planCouponPriceLabel(plan("operado"), "mensal")), "Com 30PROFANUS, R$ 584,35/mês");
  assert.equal(
    plain(planCouponPriceLabel(plan("enterprise"), "mensal")),
    "Com 30PROFANUS, a partir de R$ 1.625,00/mês",
  );
  assert.equal(
    plain(planCouponPriceLabel(plan("enterprise"), "anual")),
    "Com 30PROFANUS, a partir de R$ 16.250,00/ano",
  );
});

test("teste avulso custa um pacote de 50 créditos", () => {
  assert.equal(AVULSO_CREDITS, 50);
  assert.equal(avulsoCreditLine(), "Teste avulso · 50 créditos");
});

test("créditos explicam quantas varreduras cabem em cada plano", () => {
  assert.deepEqual(CREDIT_RUN_COSTS, { quick: 5, standard: 15, deep: 40, avulso: 50 });
  assert.deepEqual(
    CREDIT_RUN_PROFILES.map((profile) => [profile.code, profile.label]),
    [
      ["quick", "Rápida"],
      ["standard", "Padrão"],
      ["deep", "Profunda"],
      ["avulso", "Teste avulso"],
    ],
  );
  assert.equal(planCreditYield(plan("essencial")), "68 rápidas, 22 padrão ou 8 profundas");
  assert.equal(planCreditYield(plan("continuo")), "180 rápidas, 60 padrão ou 22 profundas");
  assert.equal(planCreditYield(plan("operado")), "520 rápidas, 173 padrão ou 65 profundas");
  assert.equal(planCreditYield(plan("enterprise")), null);
});

test("créditos e limites de alvos permanecem inalterados", () => {
  assert.deepEqual(
    PLANS.map((item) => [item.code, item.credits]),
    [
      ["essencial", 340],
      ["continuo", 900],
      ["operado", 2600],
      ["enterprise", null],
    ],
  );
  assert.deepEqual(
    PLANS.map((item) => item.bullets[0]),
    ["5 alvos", "20 alvos", "100 alvos", "alvos sem limite"],
  );
});

test("maxTargets define o limite numérico de cada plano", () => {
  assert.deepEqual(
    PLANS.map((item) => [item.code, item.maxTargets]),
    [
      ["essencial", 5],
      ["continuo", 20],
      ["operado", 100],
      ["enterprise", undefined],
    ],
  );
});

test("cadastro leva plano e período; CTA de proposta leva plano e período", () => {
  assert.equal(planCta(plan("continuo")).label, "Quero o Contínuo");
  assert.equal(
    planCta(plan("continuo"), "anual").href,
    "/registro?plano=continuo&periodo=anual",
  );
  assert.equal(
    planCta(plan("operado"), "mensal").href,
    "/registro?plano=operado&periodo=mensal",
  );
  assert.equal(
    planCta(plan("essencial")).href,
    "/registro?plano=essencial&periodo=mensal",
  );
  assert.equal(
    planCta(plan("enterprise"), "anual").href,
    "/precos?plano=enterprise&periodo=anual#proposta",
  );
});

test("período inválido cai no mensal", () => {
  assert.equal(isBillingPeriod("mensal"), true);
  assert.equal(isBillingPeriod("anual"), true);
  assert.equal(isBillingPeriod("semestral"), false);
  assert.equal(isBillingPeriod(null), false);
});