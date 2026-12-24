"use client";

import Link from "next/link";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { GsapButtonContent } from "@/components/ui/button-motion";
import {
  PLAN_COUPON,
  PLANS,
  avulsoCreditLine,
  planAnnualEquivalentBrl,
  planCouponPriceLabel,
  planCreditCount,
  planCta,
  planPriceLabel,
  type BillingPeriod,
} from "./plans";

const PERIODS = [
  { value: "anual", label: "Anual" },
  { value: "mensal", label: "Mensal" },
] as const;

interface BillingPeriodContextValue {
  period: BillingPeriod;
  setPeriod: (period: BillingPeriod) => void;
}

const BillingPeriodContext = createContext<BillingPeriodContextValue>({
  period: "anual",
  setPeriod: () => {},
});

export function BillingPeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<BillingPeriod>("anual");
  const value = useMemo(() => ({ period, setPeriod }), [period]);
  return (
    <BillingPeriodContext.Provider value={value}>
      {children}
    </BillingPeriodContext.Provider>
  );
}

export function useBillingPeriod(): BillingPeriodContextValue {
  return useContext(BillingPeriodContext);
}

export function BillingPeriodToggle({ name }: { name: string }) {
  const { period, setPeriod } = useBillingPeriod();
  return (
    <fieldset className="relative mt-3 inline-grid w-full max-w-full grid-cols-2 overflow-visible border border-void-600 bg-void-950 p-0.5 sm:w-auto">
      <legend className="sr-only">Período de cobrança</legend>
      <span
        id="plano-anual-selo"
        className="pointer-events-none absolute left-1/4 top-0 z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap border border-ember bg-void-950 px-2 py-0.5 font-mono text-[11px] leading-4 text-ember-text"
      >
        2 meses grátis
      </span>
      {PERIODS.map(({ value, label }) => (
        <label key={value} className="min-w-0 cursor-pointer">
          <input
            type="radio"
            name={name}
            value={value}
            checked={period === value}
            onChange={() => setPeriod(value)}
            aria-describedby={value === "anual" ? "plano-anual-selo" : undefined}
            className="peer sr-only"
          />
          <span className="flex min-h-11 w-full items-center justify-center px-3 font-mono text-[13px] font-semibold text-alabaster-300 transition-[background-color,color,scale] duration-120 ease-out hover-fine:text-alabaster-100 active:scale-[0.97] peer-checked:bg-ember peer-checked:text-on-ember peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ember-text motion-reduce:active:scale-100 sm:px-6">
            {label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function PlanComparison({ heading: Heading }: { heading: "h2" | "h3" }) {
  const { period } = useBillingPeriod();
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-5">
        <p className="max-w-[60ch] text-pretty font-text text-lg leading-7 text-alabaster-300">
          Compare quantos alvos você pode acompanhar, a frequência dos testes e por quanto tempo as evidências ficam disponíveis.
        </p>
        <BillingPeriodToggle name="periodo-cobranca" />
      </div>

      <p className="mt-8 font-mono text-body font-bold tracking-wide text-alabaster-100">
        Cupom {PLAN_COUPON.code} · {PLAN_COUPON.percent}% em qualquer plano
      </p>
      <span role="status" className="sr-only">
        {PLANS.map((plan) => `${plan.name}, ${planPriceLabel(plan, period)}`).join(". ")}
      </span>
      <div className="mt-5 grid gap-px border border-void-600 bg-void-700 md:grid-cols-2 xl:grid-cols-4">
        {PLANS.map((plan, idx) => {
          const cta = planCta(plan, period);
          const credits = planCreditCount(plan);
          const equivalent = period === "anual" ? planAnnualEquivalentBrl(plan) : null;
          const price = planPriceLabel(plan, period);
          const indexLabel = String(idx + 1).padStart(2, "0");
          return (
            <article
              key={plan.code}
              aria-labelledby={`plan-${plan.code}`}
              className={`flex min-w-0 flex-col p-5 transition-colors duration-140 sm:p-6 ${
                plan.featured
                  ? "bg-ember text-on-ember"
                  : "border-t-[3px] border-t-transparent bg-void-950 hover-fine:bg-void-900"
              }`}
            >
              <div className="flex min-h-7 flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={`font-mono text-micro font-bold tabular-nums ${
                      plan.featured ? "text-on-ember" : "text-alabaster-400"
                    }`}
                  >
                    {indexLabel}
                  </span>
                  <Heading id={`plan-${plan.code}`} className={`font-display text-xl font-bold uppercase ${plan.featured ? "text-on-ember" : "text-alabaster-100"}`}>
                    {plan.name}
                  </Heading>
                </div>
                {plan.featured && (
                  <span className="border border-on-ember bg-on-ember px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wide text-ember">
                    Recomendado
                  </span>
                )}
              </div>
              <p className={`mt-2 font-text text-sm leading-5 ${plan.featured ? "text-on-ember" : "text-alabaster-300"}`}>
                {plan.pitch}
              </p>
              <div className={`mt-5 min-h-22 border-t pt-4 ${plan.featured ? "border-on-ember/40" : "border-void-700"}`}>
                <p className={`font-mono text-[2rem] font-bold leading-none tracking-tight tabular-nums ${plan.featured ? "text-on-ember" : "text-alabaster-100"}`}>
                  <span className="sr-only">{plan.name} </span>
                  {credits ? price : "Sob consulta"}
                </p>
                <p className={`mt-1 font-mono text-micro font-bold leading-5 ${plan.featured ? "text-on-ember" : "text-alabaster-100"}`}>
                  {planCouponPriceLabel(plan, period)}
                </p>
                <p className={`mt-1 font-text text-base font-bold leading-6 ${plan.featured ? "text-on-ember" : "text-alabaster-100"}`}>
                  {credits ? `${credits} créditos por mês` : price}
                  {equivalent && (
                    <span className={plan.featured ? "block font-bold" : "block font-bold text-ember"}>
                      Equivale a {equivalent}
                    </span>
                  )}
                </p>
                <p className={`mt-1 font-text text-base font-bold leading-6 ${plan.featured ? "text-on-ember" : "text-alabaster-100"}`}>
                  {avulsoCreditLine()}
                </p>
              </div>
              <ul className={`mt-4 flex flex-1 flex-col gap-3 border-t py-5 font-text text-base leading-6 ${plan.featured ? "border-on-ember/40 text-on-ember" : "border-void-700 text-alabaster-200"}`}>
                {plan.bullets.map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 16 16"
                      aria-hidden="true"
                      className={`mt-1 shrink-0 ${plan.featured ? "text-on-ember" : "text-ember-text"}`}
                    >
                      <path d="m2 8 4 4 8-9" fill="none" stroke="currentColor" strokeWidth="1.8" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
              <Link
                href={cta.href}
                className={`pf-btn mt-2 inline-flex min-h-12 items-center justify-center gap-2.5 border px-3 py-2 text-center font-mono text-[13px] font-semibold uppercase ${
                  plan.featured
                    ? "border-on-ember bg-on-ember text-ember hover-fine:border-blood hover-fine:bg-blood hover-fine:text-on-blood active:bg-blood active:text-on-blood focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-ember"
                    : "pf-btn-outline border-line-ui bg-void-900 text-alabaster-100 hover-fine:border-ember"
                }`}
              >
                <GsapButtonContent
                  label={cta.label}
                  icon={plan.cta === "sales" ? "up-right" : "right"}
                  iconSize={15}
                />
              </Link>
            </article>
          );
        })}
      </div>
      <p className="mt-5 max-w-[80ch] text-pretty font-text text-base leading-6 text-alabaster-300">
        Cada teste consome créditos conforme o perfil escolhido. A cobrança começa após a confirmação de posse do domínio.
      </p>
    </>
  );
}
