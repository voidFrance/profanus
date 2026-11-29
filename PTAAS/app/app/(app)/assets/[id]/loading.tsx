import { TableSkeleton } from "@/app/(app)/_components/console-states";

export default function AssetDetailLoading() {
  return (
    <div className="space-y-6" role="status" aria-busy="true">
      <span className="sr-only">A carregar o alvo</span>
      <div>
        <div className="mb-3 h-3 w-16 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
        <div className="h-8 w-72 max-w-full animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        <div className="mt-2 h-3.5 w-64 animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <div className="h-36 rounded-[10px] border border-void-700 bg-void-900" />
      <TableSkeleton label="A carregar as varreduras do alvo" columns={5} rows={2} minWidth={680} />
    </div>
  );
}
