import { Skeleton } from "@/components/ui/skeleton";

export default function CreditosLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar a carteira de créditos</span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24 rounded-sm" />
          <Skeleton className="h-3.5 w-80 max-w-full rounded-sm" />
        </div>
      </div>
      <div className="rounded-lg border border-border-hairline bg-surface-elevated p-6">
        <Skeleton className="h-3 w-24 rounded-sm" />
        <Skeleton className="mt-3 h-9 w-40 rounded-sm" />
        <Skeleton className="mt-3 h-3.5 w-full max-w-md rounded-sm" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-40 rounded-lg" />
        ))}
      </div>
      <div className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="grid grid-cols-[150px_100px_110px_100px_minmax(0,1fr)] gap-4 border-b border-border-hairline px-4 py-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-2.5 w-16 rounded-sm" />
          ))}
        </div>
        <div className="divide-y divide-border-hairline/70">
          {Array.from({ length: 6 }, (_, row) => (
            <div key={row} className="grid grid-cols-[150px_100px_110px_100px_minmax(0,1fr)] gap-4 px-4 py-3.5">
              {Array.from({ length: 5 }, (_, col) => (
                <Skeleton key={col} className="h-3 rounded-sm" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
