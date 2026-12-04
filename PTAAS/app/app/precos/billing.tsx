"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  planAnnualEquivalentBrl,
  planCta,
  planPriceLabel,
  type BillingPeriod,
  type Plan,
} from "./plans";

const PERIODS: readonly BillingPeriod[] = ["mensal", "anual"];
const PERIOD_LABEL: Record<BillingPeriod, string> = {
  mensal: "Mensal",
  anual: "Anual",
};

interface BillingPeriodContextValue {
  period: BillingPeriod;
  setPeriod: (period: BillingPeriod) => void;
}

const BillingPeriodContext = createContext<BillingPeriodContextValue>({
  period: "mensal",
  setPeriod: () => {},
});

export function BillingPeriodProvider({ children }: { children: ReactNode }) {
  const [period, setPeriod] = useState<BillingPeriod>("mensal");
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

export function BillingPeriodToggle() {
  const { period, setPeriod } = useBillingPeriod();
  const buttonRefs = useRef<Record<BillingPeriod, HTMLButtonElement | null>>({
    mensal: null,
    anual: null,
  });

  function onButtonKeyDown(
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : PERIODS.length - 1;
    const next = PERIODS[(index + step) % PERIODS.length] ?? "mensal";
    setPeriod(next);
    buttonRefs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Período de cobrança"
      className="inline-flex h-10 items-center border border-line-ui bg-void-900 p-0.5"
    >
      {PERIODS.map((value, index) => {
        const active = value === period;
        return (
          <button
            key={value}
            ref={(element) => {
              buttonRefs.current[value] = element;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => setPeriod(value)}
            onKeyDown={(event) => onButtonKeyDown(event, index)}
            className={[
              "inline-flex h-8 items-center gap-2 px-3 font-mono text-micro font-medium uppercase",
              "transition-colors duration-(--motion-dur-2) ease-smooth",
              "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
              active
                ? "bg-ember-wash text-text-primary"
                : "text-text-meta hover-fine:text-text-primary",
            ].join(" ")}
          >
            {PERIOD_LABEL[value]}
            {value === "anual" ? (
              <span className="border border-current px-1.5 py-0.5 text-[10px] leading-3 tracking-normal normal-case">
                2 meses grátis
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function PlanPrice({
  plan,
  className,
  equivalentClassName,
}: {
  plan: Plan;
  className: string;
  equivalentClassName: string;
}) {
  const { period } = useBillingPeriod();
  const annualEquivalent =
    period === "anual" ? planAnnualEquivalentBrl(plan) : null;

  return (
    <>
      <p className={className} aria-live="polite">
        {planPriceLabel(plan, period)}
      </p>
      {annualEquivalent ? (
        <p className={equivalentClassName} aria-live="polite">
          equivale a {annualEquivalent}
        </p>
      ) : null}
    </>
  );
}

export function PlanCtaLink({
  plan,
  className,
  children,
}: {
  plan: Plan;
  className: string;
  children: ReactNode;
}) {
  const { period } = useBillingPeriod();
  return (
    <Link href={planCta(plan, period).href} className={className}>
      {children}
    </Link>
  );
}