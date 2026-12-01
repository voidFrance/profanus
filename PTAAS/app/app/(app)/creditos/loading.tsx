import { Skeleton } from "@/components/ui/skeleton";

export default function CreditosLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar a carteira de créditos</span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-24 rounded-none" />
          <Skeleton className="h-3.5 w-80 max-w-full rounded-none" />
        </div>
      </div>
      <div className="frame p-6">
        <Skeleton className="h-3 w-24 rounded-none" />
        <Skeleton className="mt-3 h-9 w-40 rounded-none" />
        <Skeleton className="mt-3 h-3.5 w-full max-w-md rounded-none" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-40 rounded-none" />
        ))}
      </div>
      <div className="frame">
        <div className="grid grid-cols-[150px_100px_110px_100px_minmax(0,1fr)] gap-4 border-b border-void-700 px-4 py-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-2.5 w-16 rounded-none" />
          ))}
        </div>
        <div className="divide-y divide-void-700">
          {Array.from({ length: 6 }, (_, row) => (
            <div key={row} className="grid grid-cols-[150px_100px_110px_100px_minmax(0,1fr)] gap-4 px-4 py-3.5">
              {Array.from({ length: 5 }, (_, col) => (
                <Skeleton key={col} className="h-3 rounded-none" />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
