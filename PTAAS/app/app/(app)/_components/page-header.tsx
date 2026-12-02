import type { ReactNode } from "react";
import Link from "next/link";
import type { Route } from "next";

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
        "flex flex-col gap-4 border-b border-void-700 pb-5 sm:flex-row sm:items-end sm:justify-between sm:gap-6",
        className,
      ].join(" ")}
    >
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="mb-3 inline-flex items-center gap-1.5 font-mono text-micro font-medium uppercase text-alabaster-400 transition-colors duration-(--motion-dur-2) ease-smooth hover-fine:text-alabaster-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="square"
            >
              <path d="M14 8H2M7 3L2 8l5 5" />
            </svg>
            {back.label}
          </Link>
        ) : null}
        <h1 className="text-balance font-display text-h2 font-bold uppercase text-alabaster-100">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-body text-alabaster-300">
            {description}
          </p>
        ) : null}
        {meta ? (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-micro font-medium uppercase text-alabaster-400 tabular-nums">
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
