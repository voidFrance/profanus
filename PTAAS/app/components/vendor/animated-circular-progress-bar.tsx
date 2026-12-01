"use client"

import { motion, useReducedMotion } from "motion/react"
import { DUR, EASE_SMOOTH } from "@/lib/motion"
import { cn } from "@/lib/utils"

const RADIUS = 45
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
const numberFormat = new Intl.NumberFormat("pt-BR")

interface AnimatedCircularProgressBarProps {
  value: number
  max?: number
  min?: number
  /** Legenda sob o número central, ex.: "créditos". */
  unit?: string
  /** Texto acessível do gauge inteiro (o número central é aria-hidden). */
  ariaLabel: string
  className?: string
}

/**
 * Gauge circular. Preenche de 0 até o valor uma vez, no mount, com
 * stroke-dashoffset (sem layout). Cor só por token: ember no arco, void-700 no trilho.
 */
export function AnimatedCircularProgressBar({
  value,
  max = 100,
  min = 0,
  unit,
  ariaLabel,
  className,
}: AnimatedCircularProgressBarProps) {
  const reduceMotion = useReducedMotion()
  const span = max - min
  const ratio = span > 0 ? Math.min(Math.max((value - min) / span, 0), 1) : 0
  const targetOffset = CIRCUMFERENCE * (1 - ratio)

  return (
    <div role="img" aria-label={ariaLabel} className={cn("relative size-40 shrink-0", className)}>
      <svg viewBox="0 0 100 100" fill="none" aria-hidden="true" className="-rotate-90 size-full">
        <circle cx="50" cy="50" r={RADIUS} strokeWidth="10" className="stroke-void-700" />
        <motion.circle
          cx="50"
          cy="50"
          r={RADIUS}
          strokeWidth="10"
          strokeLinecap="butt"
          strokeDasharray={CIRCUMFERENCE}
          className="stroke-ember"
          initial={reduceMotion ? false : { strokeDashoffset: CIRCUMFERENCE }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: reduceMotion ? 0 : DUR.panel, ease: EASE_SMOOTH }}
        />
      </svg>
      <div aria-hidden="true" className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-h2 leading-none tabular-nums text-alabaster-100">
          {numberFormat.format(value)}
        </span>
        {unit ? <span className="mt-1 text-micro uppercase text-alabaster-400">{unit}</span> : null}
      </div>
    </div>
  )
}
