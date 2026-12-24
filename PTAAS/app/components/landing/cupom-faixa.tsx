"use client";

import CountUp from "@/components/vendor/count-up-rb";
import DecryptedText from "@/components/vendor/decrypted-text-rb";
import { PLAN_COUPON } from "@/app/precos/plans";

/** O cupom acima dos planos: o código decifra uma vez e o percentual conta. */
export function CupomFaixa({ className = "planos-cupom" }: { className?: string }) {
  return (
    <p className={className}>
      Cupom{" "}
      <DecryptedText text={PLAN_COUPON.code} playOnView speed={18} />
      {" · "}
      <CountUp to={PLAN_COUPON.percent} duration={0.36} suffix="%" separator="" />
      {" em qualquer plano"}
    </p>
  );
}
