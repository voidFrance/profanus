import type { ReactNode } from "react";
import { TerminalCursor } from "@/components/fx/terminal-cursor";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface TableSkeletonProps {
  /** Nome acessível do que está a carregar. */
  label: string;
  columns: number;
  rows?: number;
  /** Largura mínima para forçar scroll horizontal em ecrãs pequenos. */
  minWidth?: number;
}

/** Esqueleto denso com a grelha da tabela real; só o pulso de opacidade. */
export function TableSkeleton({ label, columns, rows = 4, minWidth = 760 }: TableSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="relative overflow-x-auto rounded-lg border border-border-hairline bg-surface-elevated"
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" style={{ minWidth }}>
        <div className="flex gap-4 border-b border-border-hairline px-4 py-3">
          {Array.from({ length: columns }, (_, i) => (
            <Skeleton key={i} className="h-2.5 flex-1 rounded-[4px]" />
          ))}
        </div>
        {Array.from({ length: rows }, (_, row) => (
          <div
            key={row}
            className="flex items-center gap-4 border-b border-border-hairline/70 px-4 py-3.5 last:border-b-0"
          >
            {Array.from({ length: columns }, (_, col) => (
              <Skeleton key={col} className="h-3 flex-1 rounded-[4px]" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  /** Linha de prompt decorativa sob a descrição: "$ texto" + cursor. */
  prompt?: string | undefined;
}

/** Vazio explícito: o que falta, porquê e uma saída. */
export function EmptyState({ title, description, action, prompt }: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface-elevated px-6 py-14 text-center">
      <span
        aria-hidden="true"
        className="mb-4 grid size-9 place-items-center rounded-[6px] border border-border-hairline bg-surface-subtle"
      >
        <span className="size-1.5 bg-ember" />
      </span>
      <h2 className="text-base font-medium text-alabaster-100">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-alabaster-400">{description}</p>
      {prompt ? (
        <p aria-hidden="true" className="mt-4 font-mono text-xs text-alabaster-300">
          <span className="text-ember">$</span> {prompt}
          <TerminalCursor className="ml-0.5" />
        </p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </section>
  );
}

interface ErrorNoticeProps {
  title: string;
  description: string;
  digest?: string | undefined;
  /** Saída personalizada. Tem prioridade sobre `onRetry`. */
  action?: ReactNode;
  /** Chama o reset/refresh do segmento (ex.: `reset` do error.tsx). */
  onRetry?: (() => void) | undefined;
}

/** Falha de leitura: conteúdo vivo para leitores de ecrã e uma saída. */
export function ErrorNotice({ title, description, digest, action, onRetry }: ErrorNoticeProps) {
  const cta =
    action ??
    (onRetry ? (
      <Button variant="outline" onClick={onRetry}>
        Tentar de novo
      </Button>
    ) : null);

  return (
    <section
      role="alert"
      className="rounded-lg border border-sev-critical/40 bg-surface-elevated px-5 py-6 sm:px-6"
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="size-1.5 bg-sev-critical" />
        <h2 className="text-base font-medium text-alabaster-100">{title}</h2>
      </div>
      <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-alabaster-300">{description}</p>
      {digest ? (
        <p className="mt-2 font-mono text-[10.5px] text-alabaster-400">
          Referência <span className="text-alabaster-300">{digest}</span>
        </p>
      ) : null}
      {cta ? <div className="mt-5 flex flex-wrap gap-2">{cta}</div> : null}
    </section>
  );
}
