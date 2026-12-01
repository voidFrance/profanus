import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Icon } from "@/components/ui/icon";
import { BtnIcon, buttonClasses } from "@/components/ui/button";

interface LinkProps {
  href: Route;
  children: ReactNode;
  className?: string | undefined;
}

/** CTA primária do console: mesmo sistema do Button (primary, md). */
export function PrimaryLink({ href, children, className = "" }: LinkProps) {
  return (
    <Link href={href} className={buttonClasses({ variant: "primary", size: "md", className })}>
      <BtnIcon name="plus" />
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
        "group inline-flex items-center gap-1 whitespace-nowrap text-body font-medium text-alabaster-300",
        "transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:text-alabaster-100",
        className,
      ].join(" ")}
    >
      {children}
      <Icon
        name="arrow-right"
        className="size-3.5 transition-transform duration-(--motion-dur-2) ease-smooth group-hover-fine:translate-x-0.5"
      />
    </Link>
  );
}
