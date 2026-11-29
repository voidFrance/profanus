"use client";

import { useRef, type ReactNode } from "react";
import { motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useReducedSafe } from "@/components/landing/motion-kit";

/**
 * Inclinação 3D real: o filho roda em X/Y na direção do ponteiro, com
 * perspectiva e mola, e um reflexo especular desliza por cima — como uma
 * placa de vidro escuro na mão. Só transform/opacity; ponteiro fino apenas;
 * reduced-motion e toque ficam planos.
 */
export function Tilt3D({
  children,
  className,
  max = 7,
}: {
  children: ReactNode;
  className?: string;
  /** inclinação máxima em graus */
  max?: number;
}) {
  const reduced = useReducedSafe();
  const ref = useRef<HTMLDivElement | null>(null);
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const spring = { stiffness: 140, damping: 18, mass: 0.6 };
  const rx = useSpring(useTransform(py, [-1, 1], [max, -max]), spring);
  const ry = useSpring(useTransform(px, [-1, 1], [-max, max]), spring);
  const glareX = useSpring(useTransform(px, [-1, 1], ["-30%", "30%"]), spring);
  const glareO = useSpring(0, spring);

  if (reduced) return <div className={className}>{children}</div>;

  return (
    <div
      ref={ref}
      className={className}
      style={{ perspective: 1200 }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        px.set(((e.clientX - r.left) / r.width) * 2 - 1);
        py.set(((e.clientY - r.top) / r.height) * 2 - 1);
        glareO.set(1);
      }}
      onPointerLeave={() => {
        px.set(0);
        py.set(0);
        glareO.set(0);
      }}
    >
      <motion.div
        className="relative"
        style={{ rotateX: rx, rotateY: ry, transformStyle: "preserve-3d" }}
      >
        {children}
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-xl"
          style={{ opacity: glareO }}
        >
          <motion.span
            className="absolute -inset-y-1/2 left-1/4 w-1/2 rotate-12"
            style={{
              x: glareX,
              background:
                "linear-gradient(90deg, transparent, color-mix(in srgb, var(--color-alabaster-100) 7%, transparent), transparent)",
            }}
          />
        </motion.span>
      </motion.div>
    </div>
  );
}
