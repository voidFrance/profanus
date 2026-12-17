"use client";

import { useEffect, useState, type ReactNode } from "react";
import ClickSpark from "@/components/vendor/click-spark-rb";
import { readToken } from "@/components/webgl/webgl-gate";

function useEmberSparks(): string[] {
  const [colors, setColors] = useState<string[]>(["#ec2f24", "#ff7a45"]);
  useEffect(() => {
    setColors([readToken("--color-ember", "#ec2f24"), readToken("--color-ember-hot", "#ff7a45")]);
  }, []);
  return colors;
}

/**
 * Feedback de clique: 8 faíscas em linha, 360ms, cores ember. Teclado (Enter)
 * dispara no centro; movimento reduzido desliga (tratado no vendor).
 * `className` controla o layout do contentor (por padrão inline, à medida do filho).
 */
export function Spark({ children, className = "inline-flex !h-auto !w-fit" }: { children: ReactNode; className?: string }) {
  const colors = useEmberSparks();
  return (
    <ClickSpark
      sparkColor={colors}
      sparkSize={8}
      sparkRadius={22}
      sparkCount={8}
      sparkWidth={1.5}
      duration={360}
      easing="ease-out"
      shape="line"
      className={className}
    >
      {children}
    </ClickSpark>
  );
}
