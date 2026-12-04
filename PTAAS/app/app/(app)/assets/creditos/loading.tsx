import { Skeleton } from "@/components/ui/skeleton";

export default function AssetsCreditosLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Carregando créditos para varreduras</span>
      <div className="space-y-2">
        <Skeleton className="h-8 w-32 rounded-none" />
        <Skeleton className="h-3.5 w-72 max-w-full rounded-none" />
      </div>
      <div className="frame p-6">
        <Skeleton className="h-3 w-28 rounded-none" />
        <Skeleton className="mt-3 h-9 w-44 rounded-none" />
        <Skeleton className="mt-3 h-3.5 w-full max-w-md rounded-none" />
      </div>
      <div className="grid gap-px border border-void-700 bg-void-700 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="bg-void-900 px-4 py-4">
            <Skeleton className="h-2.5 w-16 rounded-none" />
            <Skeleton className="mt-3 h-6 w-12 rounded-none" />
            <Skeleton className="mt-2 h-2.5 w-28 rounded-none" />
          </div>
        ))}
      </div>
    </div>
  );
}