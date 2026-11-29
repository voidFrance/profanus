"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";

const LINKS = [
  { href: "/dashboard", prefix: "/dashboard", label: "Painel" },
  { href: "/assets", prefix: "/assets", label: "Alvos" },
  { href: "/runs", prefix: "/runs", label: "Runs" },
  { href: "/findings", prefix: "/findings", label: "Achados" },
] as const;

interface ShellNavProps {
  className?: string | undefined;
}

/** Nav do shell com indicador activo que desliza entre separadores (layoutId do motion). */
export function ShellNav({ className = "" }: ShellNavProps) {
  const pathname = usePathname();
  const reduced = useReducedMotion();

  return (
    <nav
      aria-label="Navegação principal"
      className={[
        "min-w-0 items-center gap-1 sm:gap-2",
        className,
      ].join(" ")}
    >
      {LINKS.map(({ href, prefix, label }) => {
        const active = pathname === prefix || pathname.startsWith(`${prefix}/`);
        return (
          <Link
            key={label}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`relative inline-flex shrink-0 items-center rounded-sm px-2.5 py-1 font-mono text-xs transition-colors duration-(--motion-dur-1) ${
              active ? "text-text" : "text-text-dim hover-fine:text-text"
            }`}
          >
            {active && (
              <motion.span
                aria-hidden="true"
                layoutId="shell-nav-active"
                className="absolute inset-0 rounded-sm bg-ember/10 shadow-[inset_0_-1px_0_var(--color-ember)]"
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 480, damping: 38 }
                }
              />
            )}
            <span className="relative">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
