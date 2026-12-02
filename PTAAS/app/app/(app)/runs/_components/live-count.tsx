"use client";

import { useState } from "react";
import CountUp from "@/components/vendor/count-up-rb";

/* Contador de execução ao vivo: o primeiro paint é estático; só conta quando
   o LiveRefresh traz um valor novo (DESIGN.md §6, 240ms). */
export function LiveCount({ value }: { value: number }) {
  const [initial] = useState(value);
  return (
    <CountUp
      from={initial}
      to={value}
      duration={0.24}
      trigger="load"
    />
  );
}
