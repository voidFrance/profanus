import { Skeleton } from "@/components/ui/skeleton";

export default function RunsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar a lista de runs</span>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-20 rounded-none" />
          <Skeleton className="h-3.5 w-80 max-w-full rounded-none" />
        </div>
        <Skeleton className="h-8 w-24 rounded-none" />
      </div>
      <Skeleton className="h-10 w-full max-w-md rounded-none" />
      <div className="flex items-center gap-2">
        <Skeleton className="h-4 w-56 rounded-none" />
      </div>
      <div className="frame">
        <div className="grid grid-cols-[120px_minmax(0,1fr)_170px_110px_120px] gap-4 border-b border-void-700 px-4 py-3">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-2.5 w-16 rounded-none" />
          ))}
        </div>
        <div className="divide-y divide-void-700">
          {Array.from({ length: 8 }, (_, row) => (
            <div
              key={row}
              className="grid grid-cols-[120px_minmax(0,1fr)_170px_110px_120px] items-center gap-4 px-4 py-3.5"
            >
              <Skeleton className="h-[18px] w-20 rounded-none" />
              <Skeleton className={`h-3.5 ${row % 3 === 0 ? "w-2/3" : "w-1/2"}`} />
              <Skeleton className="h-3 w-36 rounded-none" />
              <Skeleton className="h-3 w-16 rounded-none" />
              <Skeleton className="h-3 w-10 rounded-none" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
