import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { GuardianHead } from "@/components/guardian/guardian-sprite";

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
      className="relative overflow-x-auto rounded-lg border border-border bg-surface"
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
}

/** Vazio explícito: o que falta, porquê e uma saída. */
export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border-strong bg-surface px-6 py-14 text-center">
      <GuardianHead diameter={64} pose="observar" live={false} className="mb-5" />
      <h2 className="text-[17px] font-semibold text-fg">{title}</h2>
      <p className="mt-2 max-w-md text-[14.5px] leading-relaxed text-fg-2">{description}</p>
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
      className="rounded-xl border border-danger/40 bg-surface px-5 py-6 sm:px-6"
    >
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="size-1.5 bg-sev-critical" />
        <h2 className="text-[16px] font-semibold text-fg">{title}</h2>
      </div>
      <p className="mt-1.5 max-w-prose text-[14.5px] leading-relaxed text-fg-2">{description}</p>
      {digest ? (
        <p className="mt-2 font-mono text-[10.5px] text-alabaster-400">
          Referência <span className="text-alabaster-300">{digest}</span>
        </p>
      ) : null}
      {cta ? <div className="mt-5 flex flex-wrap gap-2">{cta}</div> : null}
    </section>
  );
}
