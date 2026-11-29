import type { ReactNode } from "react";
import { DataTable, DataTbody, DataTd, DataTh, DataThead, DataTr } from "./table";

interface TableSkeletonProps {
  /** Nome acessível do que está a carregar. */
  label: string;
  columns: number;
  rows?: number;
  /** Largura mínima para forçar scroll horizontal em ecrãs pequenos. */
  minWidth?: number;
}

/** Esqueleto de tabela com a grelha real do console; pulso só de opacidade. */
export function TableSkeleton({
  label,
  columns,
  rows = 4,
  minWidth = 760,
}: TableSkeletonProps) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <DataTable aria-hidden="true" minWidth={minWidth}>
        <DataThead>
          <DataTr>
            {Array.from({ length: columns }, (_, i) => (
              <DataTh key={i}>
                <span className="block h-2.5 w-16 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
              </DataTh>
            ))}
          </DataTr>
        </DataThead>
        <DataTbody>
          {Array.from({ length: rows }, (_, row) => (
            <DataTr key={row}>
              {Array.from({ length: columns }, (_, col) => (
                <DataTd key={col}>
                  <span
                    className="block h-3 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none"
                    style={{ width: `${46 + ((row + col) % 4) * 14}%` }}
                  />
                </DataTd>
              ))}
            </DataTr>
          ))}
        </DataTbody>
      </DataTable>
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
    <section className="dialog-in flex flex-col items-center justify-center rounded-[10px] border border-dashed border-void-700 bg-void-900/50 px-6 py-14 text-center">
      <span
        aria-hidden="true"
        className="mb-4 grid size-9 place-items-center rounded-md border border-void-700 bg-void-850"
      >
        <span className="size-1.5 bg-ember" />
      </span>
      <h2 className="text-base font-medium text-alabaster-100">{title}</h2>
      <p className="mt-1.5 max-w-md text-sm leading-relaxed text-alabaster-400">
        {description}
      </p>
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </section>
  );
}

interface ErrorNoticeProps {
  title: string;
  description: string;
  digest?: string | undefined;
  action?: ReactNode;
}

/** Falha de leitura: conteúdo vivo para leitores de ecrã e uma saída. */
export function ErrorNotice({ title, description, digest, action }: ErrorNoticeProps) {
  return (
    <section
      role="alert"
      className="rounded-[10px] border border-crit/30 bg-void-900 px-5 py-6 sm:px-6"
    >
      <h2 className="text-base font-medium text-alabaster-100">{title}</h2>
      <p className="mt-1.5 max-w-prose text-sm leading-relaxed text-alabaster-300">
        {description}
      </p>
      {digest ? (
        <p className="mt-2 font-mono text-[10.5px] text-alabaster-400">
          Referência <span className="text-alabaster-300">{digest}</span>
        </p>
      ) : null}
      {action ? <div className="mt-5 flex flex-wrap gap-2">{action}</div> : null}
    </section>
  );
}
