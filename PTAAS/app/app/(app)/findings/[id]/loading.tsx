export default function FindingDetailLoading() {
  return (
    <div className="space-y-6" role="status" aria-busy="true">
      <span className="sr-only">A carregar o detalhe do achado</span>
      <div>
        <div className="mb-3 h-3 w-16 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        <div className="flex flex-wrap items-center gap-3">
          <div className="h-6 w-16 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
          <div className="h-8 w-96 max-w-full animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        </div>
        <div className="mt-3 h-3 w-80 max-w-full animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <div className="h-20 rounded-[10px] border border-void-700 bg-void-900" />
      <div className="space-y-2">
        <div className="h-3 w-20 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        <div className="h-3.5 w-full max-w-3xl animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        <div className="h-3.5 w-4/5 max-w-2xl animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="h-64 rounded-[10px] border border-void-700 bg-void-900" />
        <div className="h-64 rounded-[10px] border border-void-700 bg-void-900" />
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="h-32 rounded-[10px] border border-void-700 bg-void-900" />
        <div className="h-32 rounded-[10px] border border-void-700 bg-void-900" />
      </div>
    </div>
  );
}
