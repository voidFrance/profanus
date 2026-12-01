import { Skeleton } from "@/components/ui/skeleton";

/** Espelha a lista de alvos: cabeçalho, tabela densa e linhas com a grelha real. */
export default function AssetsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Carregando os alvos</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-28 rounded-none" />
          <Skeleton className="h-3.5 w-96 max-w-full rounded-none" />
        </div>
        <Skeleton className="h-10 w-28 rounded-none" />
      </div>

      <div className="relative overflow-x-auto frame">
        <div className="flex gap-4 border-b border-void-700 px-4 py-3" style={{ minWidth: 860 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-2.5 flex-1 rounded-none" />
          ))}
        </div>
        <div style={{ minWidth: 860 }}>
          {Array.from({ length: 5 }, (_, row) => (
            <div key={row} className="flex items-center gap-4 border-b border-void-700/70 px-4 py-3.5 last:border-b-0">
              <Skeleton className="h-3.5 flex-[2] rounded-none" />
              <Skeleton className="h-4 flex-1 rounded-none" />
              <Skeleton className="h-4 flex-1 rounded-none" />
              <Skeleton className="h-3 flex-1 rounded-none" />
              <Skeleton className="h-4 flex-1 rounded-none" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
