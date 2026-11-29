import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Icon } from "@/components/ui/icon";

export interface PageHeaderProps {
  title: ReactNode;
  /** Uma linha. Se o título já diz tudo, deixe vazio. */
  description?: string | undefined;
  /** Acção primária da página, alinhada à direita. */
  action?: ReactNode;
  /** Linha mono pequena para detalhe técnico (ex.: id do run). */
  meta?: ReactNode;
  back?: { href: Route; label: string } | undefined;
  className?: string | undefined;
}

/** Cabeçalho do console: título, uma linha de contexto e as acções à direita. */
export function PageHeader({
  title,
  description,
  action,
  meta,
  back,
  className = "",
}: PageHeaderProps) {
  return (
    <header
      className={[
        "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between sm:gap-6",
        className,
      ].join(" ")}
    >
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="mb-3 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember"
          >
            <Icon name="arrow-left" className="size-3.5" />
            {back.label}
          </Link>
        ) : null}
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-alabaster-100 sm:text-[28px] sm:leading-tight">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-alabaster-400">
            {description}
          </p>
        ) : null}
        {meta ? (
          <div className="mt-2 font-mono text-[10.5px] tracking-[0.04em] text-alabaster-400 tabular-nums">
            {meta}
          </div>
        ) : null}
      </div>

      {action ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>
      ) : null}
    </header>
  );
}
