import { Skeleton } from "@/components/ui/skeleton";

const ROWS = 8;
const COLUMN_WIDTHS = ["w-16", "w-56", "w-24", "w-36", "w-20", "w-16"];

export default function FindingsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar a lista de achados</span>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-3.5 w-96 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24" />
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-8 w-24" />
        ))}
      </div>

      <div className="overflow-hidden rounded-[8px] border border-border-hairline">
        <div className="flex h-9 items-center gap-6 border-b border-border-hairline bg-surface-elevated px-4">
          {COLUMN_WIDTHS.map((width, index) => (
            <Skeleton key={index} className={`h-2.5 ${width}`} />
          ))}
        </div>
        {Array.from({ length: ROWS }, (_, row) => (
          <div
            key={row}
            className="flex h-11 items-center gap-6 border-b border-border-hairline px-4 last:border-b-0"
          >
            {COLUMN_WIDTHS.map((width, col) => (
              <Skeleton
                key={col}
                className={`h-3 ${width}`}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
