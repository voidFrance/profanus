export default function RunDetailLoading() {
  return (
    <div className="space-y-6" role="status" aria-busy="true">
      <span className="sr-only">A carregar o detalhe do run</span>
      <div>
        <div className="mb-3 h-3 w-16 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        <div className="h-8 w-80 max-w-full animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        <div className="mt-2 h-3.5 w-96 max-w-full animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <div className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <div className="border-b border-void-700 px-5 py-3.5">
          <div className="h-4 w-16 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <div
            key={i}
            className="flex items-center gap-3 border-b border-void-700/70 px-5 py-3.5 last:border-0"
          >
            <div className="size-2.5 shrink-0 animate-pulse rounded-full bg-void-800 motion-reduce:animate-none" />
            <div className="h-3.5 w-32 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
            <div className="ml-auto h-3 w-20 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
      <div className="overflow-hidden rounded-[10px] border border-void-700 bg-void-900">
        <div className="border-b border-void-700 px-5 py-3.5">
          <div className="h-4 w-20 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        </div>
        <div className="h-20" />
      </div>
    </div>
  );
}
