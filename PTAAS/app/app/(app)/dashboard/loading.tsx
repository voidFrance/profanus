import { Skeleton } from "@/components/ui/skeleton";

/** Espelha o layout Dev do painel: cabeçalho, faixa de métricas, fila e listas. */
export default function DashboardLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar o painel</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <Skeleton className="h-7 w-32 rounded-[4px]" />
          <Skeleton className="h-3.5 w-72 max-w-full rounded-[4px]" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-24 rounded-[6px]" />
          <Skeleton className="h-10 w-28 rounded-[6px]" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-hairline bg-border-hairline lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3 bg-surface-elevated px-4 py-4">
            <Skeleton className="h-2.5 w-20 rounded-[4px]" />
            <Skeleton className="h-7 w-12 rounded-[4px]" />
            <Skeleton className="h-3 w-32 rounded-[4px]" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="border-b border-border-hairline px-4 py-3">
          <Skeleton className="h-2.5 w-24 rounded-[4px]" />
        </div>
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-border-hairline/70 px-4 py-3 last:border-b-0">
            <Skeleton className="h-8 w-[3px] rounded-[1px]" />
            <Skeleton className="h-4 w-14 rounded-[4px]" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-3/5 rounded-[4px]" />
              <Skeleton className="h-2.5 w-2/5 rounded-[4px]" />
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="border-b border-border-hairline px-4 py-3">
          <Skeleton className="h-2.5 w-32 rounded-[4px]" />
        </div>
        <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div className="space-y-2">
            <Skeleton className="h-5 w-56 rounded-[4px]" />
          </div>
          <Skeleton className="h-4 w-64 rounded-[4px]" />
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="border-b border-border-hairline px-4 py-3">
          <Skeleton className="h-2.5 w-16 rounded-[4px]" />
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border-hairline/70 px-4 py-2.5 last:border-b-0">
            <Skeleton className="h-3.5 flex-1 rounded-[4px]" />
            <Skeleton className="h-3 w-16 rounded-[4px]" />
            <Skeleton className="h-4 w-20 rounded-[4px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
