"use client"

import { motion, useReducedMotion, type MotionStyle, type Transition } from "motion/react"

import { cn } from "@/lib/utils"

/** Velocidade constante para o percurso do feixe (equivalente a `linear`, em cubic-bezier). */
const BEAM_EASE = [0, 0, 1, 1] as const

interface BorderBeamProps {
  /**
   * The size of the border beam.
   */
  size?: number
  /**
   * The duration of the border beam.
   */
  duration?: number
  /**
   * The delay of the border beam.
   */
  delay?: number
  /**
   * The color of the border beam from. Token reference, e.g. "var(--color-ember)".
   */
  colorFrom?: string
  /**
   * The color of the border beam to. Token reference, e.g. "var(--color-ember-hot)".
   */
  colorTo?: string
  /**
   * The motion transition of the border beam.
   */
  transition?: Transition
  /**
   * The class name of the border beam.
   */
  className?: string
  /**
   * The style of the border beam.
   */
  style?: React.CSSProperties
  /**
   * Whether to reverse the animation direction.
   */
  reverse?: boolean
  /**
   * The initial offset position (0-100).
   */
  initialOffset?: number
  /**
   * The border width of the beam.
   */
  borderWidth?: number
}

export const BorderBeam = ({
  className,
  size = 50,
  delay = 0,
  duration = 6,
  colorFrom = "var(--color-ember)",
  colorTo = "var(--color-ember-hot)",
  transition,
  style,
  reverse = false,
  initialOffset = 0,
  borderWidth = 1,
}: BorderBeamProps) => {
  const reduceMotion = useReducedMotion()

  if (reduceMotion) {
    // Sem movimento: contorno estático na cor de acento.
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] border"
        style={{ borderColor: colorFrom, borderWidth }}
      />
    )
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 rounded-[inherit] border-(length:--border-beam-width) border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(currentColor,currentColor)] mask-intersect [mask-clip:padding-box,border-box]"
      style={
        {
          "--border-beam-width": `${borderWidth}px`,
        } as React.CSSProperties
      }
    >
      <motion.div
        className={cn(
          "absolute aspect-square",
          "bg-linear-to-l from-(--color-from) via-(--color-to) to-transparent",
          className
        )}
        style={
          {
            width: size,
            offsetPath: `rect(0 auto auto 0 round ${size}px)`,
            "--color-from": colorFrom,
            "--color-to": colorTo,
            ...style,
          } as MotionStyle
        }
        initial={{ offsetDistance: `${initialOffset}%` }}
        animate={{
          offsetDistance: reverse
            ? [`${100 - initialOffset}%`, `${-initialOffset}%`]
            : [`${initialOffset}%`, `${100 + initialOffset}%`],
        }}
        transition={{
          repeat: Infinity,
          ease: BEAM_EASE,
          duration,
          delay: -delay,
          ...transition,
        }}
      />
    </div>
  )
}
