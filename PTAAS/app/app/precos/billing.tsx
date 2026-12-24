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

const PERIODS: readonly BillingPeriod[] = ["anual", "mensal"];
const PERIOD_LABEL: Record<BillingPeriod, string> = {
  mensal: "Mensal",
  anual: "Anual",
};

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
    const next = PERIODS[(index + step) % PERIODS.length] ?? "anual";
    setPeriod(next);
    buttonRefs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Período de cobrança"
      className="relative mt-3 grid w-full max-w-full grid-cols-2 overflow-visible rounded-md border border-void-700 bg-void-900 p-1 sm:inline-grid sm:w-auto"
    >
      <span
        id="plano-anual-selo"
        className="pointer-events-none absolute left-1/4 top-0 z-10 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap border border-ember bg-void-950 px-2 py-0.5 font-mono text-micro text-ember-text"
      >
        2 meses grátis
      </span>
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
            aria-describedby={value === "anual" ? "plano-anual-selo" : undefined}
            tabIndex={active ? 0 : -1}
            onClick={() => setPeriod(value)}
            onKeyDown={(event) => onButtonKeyDown(event, index)}
            className={[
              "inline-flex min-h-11 w-full items-center justify-center rounded-sm px-4 font-text text-sm font-medium",
              "transition-colors duration-(--motion-dur-2) ease-smooth",
              "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
              active
                ? "bg-ember-wash text-text-primary"
                : "text-text-meta hover-fine:text-text-primary",
            ].join(" ")}
          >
            {PERIOD_LABEL[value]}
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