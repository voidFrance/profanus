import { Skeleton } from "@/components/ui/skeleton";

export default function RunDetailLoading() {
  return (
    <div className="space-y-8" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar o detalhe do run</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-3">
          <Skeleton className="h-3 w-44 rounded-sm" />
          <Skeleton className="h-8 w-80 max-w-full rounded-sm" />
          <Skeleton className="h-3 w-96 max-w-full rounded-sm" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-6 w-24 rounded-[4px]" />
          <Skeleton className="h-8 w-24 rounded-md" />
        </div>
      </div>

      <div className="rounded-[8px] border border-border-hairline bg-surface-elevated p-4">
        <Skeleton className="mb-3 h-3 w-36 rounded-sm" />
        <div className="flex flex-wrap gap-3">
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-32 rounded-[8px]" />
          ))}
        </div>
      </div>

      <section className="space-y-3">
        <Skeleton className="h-4 w-16 rounded-sm" />
        <div className="overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
          {Array.from({ length: 5 }, (_, row) => (
            <div
              key={row}
              className="grid grid-cols-[minmax(0,1.2fr)_120px_110px_100px_minmax(0,1fr)] items-center gap-4 border-b border-border-hairline/70 px-4 py-3.5 last:border-0"
            >
              <Skeleton className="h-3.5 w-28 rounded-sm" />
              <Skeleton className="h-[18px] w-20 rounded-[4px]" />
              <Skeleton className="h-3 w-16 rounded-sm" />
              <Skeleton className="h-3 w-14 rounded-sm" />
              <Skeleton className="h-1.5 w-40 max-w-full rounded-[2px]" />
            </div>
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-[8px] border border-border-hairline bg-surface-base">
        <div className="border-b border-border-hairline bg-surface-elevated px-4 py-3">
          <Skeleton className="h-4 w-24 rounded-sm" />
        </div>
        <div className="space-y-2 px-4 py-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className={`h-3 rounded-sm ${i % 2 ? "w-3/4" : "w-1/2"}`} />
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-[8px] border border-border-hairline bg-surface-elevated">
        {Array.from({ length: 4 }, (_, row) => (
          <div
            key={row}
            className="flex items-center gap-3 border-b border-border-hairline px-4 py-2.5 last:border-0"
          >
            <Skeleton className="h-8 w-[3px] rounded-full" />
            <Skeleton className="h-[18px] w-20 rounded-[4px]" />
            <Skeleton className="h-3.5 w-1/2 rounded-sm" />
          </div>
        ))}
      </section>
    </div>
  );
}
