import { TableSkeleton } from "@/app/(app)/_components/console-states";

export default function RunsLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar a lista de runs</span>
      <div>
        <div className="h-8 w-20 animate-pulse rounded-sm bg-void-800 motion-reduce:animate-none" />
        <div className="mt-2 h-3.5 w-80 max-w-full animate-pulse rounded-sm bg-void-850 motion-reduce:animate-none" />
      </div>
      <div className="h-10 w-full max-w-md animate-pulse rounded-lg bg-void-850 motion-reduce:animate-none" />
      <TableSkeleton label="A carregar runs" columns={6} rows={4} minWidth={760} />
    </div>
  );
}
