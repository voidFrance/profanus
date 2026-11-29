import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Icon } from "@/components/ui/icon";

interface LinkProps {
  href: Route;
  children: ReactNode;
  className?: string | undefined;
}

/** CTA primária do console: ember sólido, glare no hover, altura 40. */
export function PrimaryLink({ href, children, className = "" }: LinkProps) {
  return (
    <Link
      href={href}
      className={[
        "glare inline-flex h-10 items-center justify-center rounded-md border border-ember bg-ember px-4",
        "font-sans text-sm font-medium text-on-ember",
        "transition-[transform,background-color] duration-(--motion-dur-hover) ease-out",
        "hover-fine:-translate-y-px active:translate-y-0",
        className,
      ].join(" ")}
    >
      {children}
    </Link>
  );
}

/** Ligação de texto com seta; sem acento para não competir com a CTA. */
export function ArrowLink({ href, children, className = "" }: LinkProps) {
  return (
    <Link
      href={href}
      className={[
        "group inline-flex items-center gap-1 whitespace-nowrap text-[13px] font-medium text-alabaster-300",
        "transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100",
        className,
      ].join(" ")}
    >
      {children}
      <Icon
        name="arrow-right"
        className="size-3.5 transition-transform duration-(--motion-dur-2) ease-out group-hover-fine:translate-x-0.5"
      />
    </Link>
  );
}
