"use client"

import React, { type HTMLAttributes } from "react"
import { motion, useReducedMotion } from "motion/react"

import { cn } from "@/lib/utils"
import { DUR, EASE_SMOOTH, STAGGER } from "@/lib/motion"

/** Teto do atraso acumulado: a lista inteira entra em no máximo 240ms. */
const MAX_DELAY = 0.24

export interface AnimatedListProps extends HTMLAttributes<HTMLElement> {
  children: React.ReactNode
  /** `ul` renderiza cada item como `li`; `div` como `div`. */
  as?: "ul" | "div"
  /** Atraso entre irmãos, em segundos. */
  stagger?: number
}

/**
 * Lista que entra uma vez, item a item, na ordem dos filhos.
 * Cada item sobe 8px e ganha opacidade; depois de entrar não se move
 * (sem `layout`, sem ciclo). Em prefers-reduced-motion só há opacidade.
 */
export function AnimatedList({
  children,
  as = "div",
  stagger = STAGGER,
  className,
  ...props
}: AnimatedListProps) {
  const reduceMotion = useReducedMotion()
  const items = React.Children.toArray(children)
  const Container = as
  const Item = as === "ul" ? motion.li : motion.div

  return (
    <Container className={cn(className)} {...props}>
      {items.map((child, index) => {
        const key = React.isValidElement(child) && child.key !== null ? child.key : index
        const delay = reduceMotion ? 0 : Math.min(index * stagger, MAX_DELAY)
        return (
          <Item
            key={key}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={reduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            transition={{
              duration: reduceMotion ? DUR.hover : DUR.reveal,
              ease: EASE_SMOOTH,
              delay,
            }}
          >
            {child}
          </Item>
        )
      })}
    </Container>
  )
}
