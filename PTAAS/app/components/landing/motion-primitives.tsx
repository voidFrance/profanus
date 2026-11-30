"use client";

/**
 * Primitivas de movimento da landing.
 * Só transform/opacity (o reveal pode usar blur na entrada); tudo colapsa
 * para o estado final com prefers-reduced-motion.
 */

import {
  useRef,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  type MotionProps,
  type MotionStyle,
} from "motion/react";

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

/** Revelação on-scroll: sobe 26px e aparece; `blur` para o primeiro bloco. */
export function Reveal({
  children,
  delay = 0,
  blur = false,
  className,
  as = "div",
}: {
  children: ReactNode;
  delay?: number;
  blur?: boolean;
  className?: string;
  as?: "div" | "li" | "section" | "h2" | "p";
}) {
  const reduced = useReducedMotion();
  const Comp = motion[as];

  const revealProps: MotionProps = reduced
    ? { initial: false, animate: { opacity: 1, y: 0 } }
    : {
        initial: {
          opacity: 0,
          y: 26,
          ...(blur ? { filter: "blur(10px)" } : {}),
        },
        whileInView: {
          opacity: 1,
          y: 0,
          ...(blur ? { filter: "blur(0px)" } : {}),
        },
        viewport: { once: true, margin: "0px 0px 15% 0px" },
        transition: {
          duration: blur ? 0.55 : 0.45,
          ease: EASE_OUT,
          delay,
        },
      };

  return (
    <Comp className={className} {...revealProps}>
      {children}
    </Comp>
  );
}

/**
 * CTA magnético: deslocamento máximo de 3px/2px na direcção do ponteiro.
 * Com reduced-motion ou ponteiro grosso fica um botão normal.
 */
export function Magnetic({
  children,
  className,
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 300, damping: 26, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 300, damping: 26, mass: 0.4 });
  const ref = useRef<HTMLDivElement | null>(null);

  if (reduced) {
    return (
      <div ref={ref} className={className} style={style}>
        {children}
      </div>
    );
  }

  const motionStyle: MotionStyle = { x: sx, y: sy };
  if (style) Object.assign(motionStyle, style);

  return (
    <motion.div
      ref={ref}
      className={className}
      style={motionStyle}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const rect = event.currentTarget.getBoundingClientRect();
        const dx = event.clientX - (rect.left + rect.width / 2);
        const dy = event.clientY - (rect.top + rect.height / 2);
        x.set(Math.max(-3, Math.min(3, dx * 0.08)));
        y.set(Math.max(-2, Math.min(2, dy * 0.06)));
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}
