"use client"

import { useEffect, useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react"
import { animate, useInView, useReducedMotion } from "motion/react"

import { DUR, EASE_SMOOTH } from "@/lib/motion"
import { cn } from "@/lib/utils"

interface NumberTickerProps extends Omit<ComponentPropsWithoutRef<"span">, "children"> {
  value: number
  startValue?: number
  delay?: number
  decimalPlaces?: number
}

function format(n: number, decimalPlaces: number): string {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: decimalPlaces,
    maximumFractionDigits: decimalPlaces,
  }).format(n)
}

/**
 * SSR and no-JS render the final value, so the text is readable and never flashes 0.
 * On mount the text node is set to startValue before paint, then counts up once
 * when the element enters view. Reduced motion keeps the final value throughout.
 * The visual text is aria-hidden; an sr-only copy carries the final value.
 */
export function NumberTicker({
  value,
  startValue = 0,
  delay = 0,
  className,
  decimalPlaces = 0,
  ...props
}: NumberTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduceMotion = useReducedMotion()
  const inView = useInView(ref, { once: true })
  const finalText = format(value, decimalPlaces)

  // Write into the existing text node instead of replacing it, so React's reference stays valid.
  useLayoutEffect(() => {
    const node = ref.current?.firstChild
    if (!(node instanceof Text)) return
    node.data = reduceMotion ? finalText : format(startValue, decimalPlaces)
  }, [reduceMotion, startValue, decimalPlaces, finalText])

  useEffect(() => {
    const node = ref.current?.firstChild
    if (!inView || reduceMotion || !(node instanceof Text)) return

    const controls = animate(startValue, value, {
      duration: DUR.panel,
      ease: EASE_SMOOTH,
      delay,
      onUpdate(latest) {
        node.data = format(latest, decimalPlaces)
      },
      onComplete() {
        node.data = finalText
      },
    })

    return () => {
      controls.stop()
      node.data = finalText
    }
  }, [inView, reduceMotion, value, startValue, delay, decimalPlaces, finalText])

  return (
    <span className={cn("inline-block tracking-wider tabular-nums", className)} {...props}>
      <span ref={ref} aria-hidden="true">
        {finalText}
      </span>
      <span className="sr-only">{finalText}</span>
    </span>
  )
}
