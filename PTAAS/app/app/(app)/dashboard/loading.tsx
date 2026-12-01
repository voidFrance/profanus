import { Skeleton } from "@/components/ui/skeleton";

/** Espelha o layout Dev do painel: cabeçalho, faixa de métricas, fila e listas. */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar o painel</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-32 rounded-none" />
          <Skeleton className="h-3.5 w-72 max-w-full rounded-none" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-24 rounded-none" />
          <Skeleton className="h-10 w-28 rounded-none" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden border border-void-700 bg-void-700 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 bg-void-900 px-4 py-4">
            <Skeleton className="h-2.5 w-20 rounded-none" />
            <Skeleton className="h-7 w-12 rounded-none" />
            <Skeleton className="h-3 w-32 rounded-none" />
          </div>
        ))}
      </div>

      <div className="frame">
        <div className="border-b border-void-700 px-4 py-3">
          <Skeleton className="h-2.5 w-24 rounded-none" />
        </div>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-void-700/70 px-4 py-3 last:border-b-0">
            <Skeleton className="h-8 w-[3px] rounded-none" />
            <Skeleton className="h-4 w-14 rounded-none" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-3/5 rounded-none" />
              <Skeleton className="h-2.5 w-2/5 rounded-none" />
            </div>
          </div>
        ))}
      </div>

      <div className="frame">
        <div className="border-b border-void-700 px-4 py-3">
          <Skeleton className="h-2.5 w-32 rounded-none" />
        </div>
        <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="space-y-2">
            <Skeleton className="h-5 w-56 rounded-none" />
          </div>
          <Skeleton className="h-4 w-64 rounded-none" />
        </div>
      </div>

      <div className="frame">
        <div className="border-b border-void-700 px-4 py-3">
          <Skeleton className="h-2.5 w-16 rounded-none" />
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-void-700/70 px-4 py-2.5 last:border-b-0">
            <Skeleton className="h-3.5 flex-1 rounded-none" />
            <Skeleton className="h-3 w-16 rounded-none" />
            <Skeleton className="h-4 w-20 rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
