export default function DashboardLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar o painel</span>

      <div>
        <div className="h-8 w-36 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        <div className="mt-2 h-3.5 w-80 max-w-full animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div
            key={i}
            className="rounded-[10px] border border-void-700 bg-void-900 p-5"
          >
            <div className="h-2.5 w-20 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
            <div className="mt-4 h-8 w-14 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
            <div className="mt-3 h-3 w-32 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <div className="h-9 border-b border-void-700 bg-void-850/40" />
        <div className="flex items-center justify-between gap-6 px-5 py-5">
          <div className="space-y-2">
            <div className="h-5 w-56 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
            <div className="h-3 w-72 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
          </div>
          <div className="h-4 w-20 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        </div>
      </div>

      <div className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <div className="border-b border-void-700 px-5 py-3.5">
          <div className="h-4 w-16 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        </div>
        {Array.from({ length: 4 }, (_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 border-b border-void-700/70 px-5 py-4 last:border-0"
          >
            <div className="h-3.5 w-52 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
            <div className="h-3.5 w-28 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}
