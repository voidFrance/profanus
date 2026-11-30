import { Skeleton } from "@/components/ui/skeleton";

const ROWS = 8;
/** Mesmas colunas e larguras de `FindingsTable` (findings/_components/findings-table.tsx). */
const GRID =
  "grid grid-cols-[150px_minmax(0,1fr)_160px_240px_130px_120px] items-center gap-0";
const CELL_WIDTHS = ["w-16", "w-3/4", "w-20", "w-3/4", "w-16", "w-14"];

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

      <div className="overflow-x-auto rounded-[8px] border border-border-hairline">
        <div className="min-w-[920px]">
          <div className={`${GRID} h-9 border-b border-border-hairline bg-surface-elevated px-4`}>
            {CELL_WIDTHS.map((_, index) => (
              <Skeleton key={index} className="h-2.5 w-14" />
            ))}
          </div>
          {Array.from({ length: ROWS }, (_, row) => (
            <div key={row} className={`${GRID} h-11 border-b border-border-hairline px-4 last:border-b-0`}>
              {CELL_WIDTHS.map((width, col) => (
                <Skeleton key={col} className={`h-3 ${width}`} />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
