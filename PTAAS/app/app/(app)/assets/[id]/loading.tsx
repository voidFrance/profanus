import { Skeleton } from "@/components/ui/skeleton";

/** Espelha o detalhe do alvo: cabeçalho, faixa de dados, ações e tabela de varreduras. */
export default function AssetDetailLoading() {
  return (
    <div className="space-y-6" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">A carregar o alvo</span>

      <div className="space-y-2.5">
        <Skeleton className="h-3 w-16 rounded-[4px]" />
        <Skeleton className="h-8 w-72 max-w-full rounded-[4px]" />
        <Skeleton className="h-3.5 w-64 max-w-full rounded-[4px]" />
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border-hairline bg-border-hairline sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="space-y-2.5 bg-surface-elevated px-4 py-3.5">
            <Skeleton className="h-2.5 w-14 rounded-[4px]" />
            <Skeleton className="h-4 w-20 rounded-[4px]" />
          </div>
        ))}
      </div>

      <div className="h-36 rounded-lg border border-border-hairline bg-surface-elevated p-4">
        <Skeleton className="h-3 w-40 rounded-[4px]" />
        <Skeleton className="mt-4 h-8 w-full rounded-[6px]" />
      </div>

      <div className="overflow-hidden rounded-lg border border-border-hairline bg-surface-elevated">
        <div className="border-b border-border-hairline px-4 py-3">
          <Skeleton className="h-2.5 w-24 rounded-[4px]" />
        </div>
        {Array.from({ length: 2 }, (_, row) => (
          <div key={row} className="flex items-center gap-4 border-b border-border-hairline/70 px-4 py-3.5 last:border-b-0">
            <Skeleton className="h-4 w-20 rounded-[4px]" />
            <Skeleton className="h-3 flex-1 rounded-[4px]" />
            <Skeleton className="h-3 w-16 rounded-[4px]" />
          </div>
        ))}
      </div>
    </div>
  );
}
