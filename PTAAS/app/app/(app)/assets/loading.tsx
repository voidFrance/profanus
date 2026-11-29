import { Skeleton } from "@/components/ui/skeleton";

/** Espelha a lista de alvos: cabeçalho, tabela densa e linhas com a grelha real. */
export default function AssetsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar os alvos</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-28 rounded-[4px]" />
          <Skeleton className="h-3.5 w-96 max-w-full rounded-[4px]" />
        </div>
        <Skeleton className="h-10 w-28 rounded-[6px]" />
      </div>

      <div className="relative overflow-x-auto rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="flex gap-4 border-b border-border-hairline px-4 py-3" style={{ minWidth: 860 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-2.5 flex-1 rounded-[4px]" />
          ))}
        </div>
        <div style={{ minWidth: 860 }}>
          {Array.from({ length: 5 }, (_, row) => (
            <div key={row} className="flex items-center gap-4 border-b border-border-hairline/70 px-4 py-3.5 last:border-b-0">
              <Skeleton className="h-3.5 flex-[2] rounded-[4px]" />
              <Skeleton className="h-4 flex-1 rounded-[4px]" />
              <Skeleton className="h-4 flex-1 rounded-[4px]" />
              <Skeleton className="h-3 flex-1 rounded-[4px]" />
              <Skeleton className="h-4 flex-1 rounded-[4px]" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
