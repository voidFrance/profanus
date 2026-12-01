import { Skeleton } from "@/components/ui/skeleton";

export default function FindingDetailLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Carregando o detalhe do achado</span>

      <header className="space-y-3">
        <Skeleton className="h-3 w-40" />
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2.5">
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-8 w-[28rem] max-w-full" />
            <Skeleton className="h-3 w-96 max-w-full" />
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-20" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-8 w-24" />
          </div>
        </div>
      </header>

      <div className="flex flex-wrap divide-x divide-void-700 frame">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="min-w-[120px] flex-1 space-y-2 px-4 py-3">
            <Skeleton className="h-2.5 w-16" />
            <Skeleton className="h-3.5 w-24" />
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <Skeleton className="h-3 w-20" />
        <div className="grid gap-3 lg:grid-cols-2">
          <Skeleton className="h-64 rounded-none" />
          <Skeleton className="h-64 rounded-none" />
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Skeleton className="h-28 rounded-none" />
        <Skeleton className="h-28 rounded-none" />
      </div>

      <Skeleton className="h-12 rounded-none" />
    </div>
  );
}
