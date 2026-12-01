import { type ComponentPropsWithoutRef, type ElementType, type ReactNode } from "react"

import { cn } from "@/lib/utils"

interface BentoGridProps extends ComponentPropsWithoutRef<"div"> {
  children: ReactNode
  className?: string
}

interface BentoCardProps extends ComponentPropsWithoutRef<"div"> {
  name: string
  description: string
  Icon: ElementType
  /** Elemento decorativo de cor de token, em fluxo acima do texto. */
  visual?: ReactNode
  /** Linha de prova: o que o registro comprova. */
  proof?: string
  href?: string
  cta?: string
  className?: string
}

/** Grade de hairlines (gap-px sobre void-700), como as demais listas da landing. */
const BentoGrid = ({ children, className, ...props }: BentoGridProps) => {
  return (
    <div
      className={cn(
        "grid w-full grid-cols-1 gap-px border border-void-700 bg-void-700 md:grid-cols-2 lg:grid-cols-3",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

const BentoCard = ({
  name,
  className,
  visual,
  Icon,
  description,
  proof,
  href,
  cta,
  ...props
}: BentoCardProps) => (
  <div
    className={cn(
      "group flex min-h-64 flex-col justify-between gap-8 bg-void-950 p-5 sm:p-8",
      "transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:bg-void-900",
      className
    )}
    {...props}
  >
    {visual ? <div aria-hidden="true">{visual}</div> : null}
    <div className="flex min-w-0 flex-col gap-3">
      <Icon aria-hidden="true" className="size-8 text-alabaster-300" />
      <h3 className="font-display text-h3 font-bold uppercase text-alabaster-100">{name}</h3>
      <p className="max-w-[34ch] text-pretty text-body text-alabaster-300">{description}</p>
      {proof ? (
        <p className="border-t border-void-700 pt-3 font-mono text-micro uppercase text-alabaster-400">
          {proof}
        </p>
      ) : null}
      {href && cta ? (
        <a
          href={href}
          className="mt-1 inline-flex w-fit items-center font-mono text-micro font-medium uppercase text-alabaster-300 underline decoration-void-600 underline-offset-[6px] transition-colors duration-140 ease-smooth hover-fine:text-alabaster-100 hover-fine:decoration-ember"
        >
          {cta}
        </a>
      ) : null}
    </div>
  </div>
)

export { BentoCard, BentoGrid }
