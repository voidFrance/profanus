import { TableSkeleton } from "@/app/(app)/_components/console-states";

export default function AssetsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar os alvos</span>
      <div>
        <div className="h-8 w-28 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        <div className="mt-2 h-3.5 w-96 max-w-full animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <TableSkeleton label="A carregar a tabela de alvos" columns={6} rows={4} minWidth={860} />
    </div>
  );
}
