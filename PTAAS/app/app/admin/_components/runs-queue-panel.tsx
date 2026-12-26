"use client";

import { Frame } from "@/components/hud/frame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  formatInt,
  formatPendingAge,
  isQueueStale,
  type AdminRunListItem,
} from "../_lib/format";

export interface RunsQueuePanelProps {
  runs: AdminRunListItem[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  filterOrg: { id: string; name: string } | null;
  onClearFilter: () => void;
  onLoadMore: () => void;
  onRetry: () => void;
  onOpenOrgId: (orgId: string) => void;
}

export function RunsQueuePanel({
  runs,
  loading,
  loadingMore,
  hasMore,
  error,
  filterOrg,
  onClearFilter,
  onLoadMore,
  onRetry,
  onOpenOrgId,
}: RunsQueuePanelProps) {
  return (
    <section aria-labelledby="admin-queue-heading">
      <Frame
        variant="flush"
        header={<span id="admin-queue-heading">/03  FILA DE VARREDURAS</span>}
        meta={
          loading && runs.length === 0
            ? "CARREGANDO..."
            : runs.length === 0
              ? "FILA LIVRE"
              : `${formatInt(runs.length)} EM ANDAMENTO`
        }
      >
        {filterOrg ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-void-700 bg-ember-wash px-4 py-2.5">
            <span className="font-mono text-micro uppercase text-alabaster-100">
              FILTRADO POR CLIENTE: <strong className="text-ember-text">{filterOrg.name}</strong>
            </span>
            <Button variant="outline" size="sm" onClick={onClearFilter}>
              Limpar filtro
            </Button>
          </div>
        ) : null}

        {error ? (
          <div className="flex flex-col items-start gap-3 p-6">
            <p className="font-mono text-micro uppercase text-ember-text">
              ERRO AO CARREGAR FILA
            </p>
            <p className="text-body text-alabaster-300">{error}</p>
            <Button variant="outline" size="sm" onClick={onRetry}>
              Tentar novamente
            </Button>
          </div>
        ) : loading && runs.length === 0 ? (
          <div className="divide-y divide-void-700">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="flex items-center justify-between gap-4 px-4 py-4">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : runs.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="font-mono text-micro uppercase text-state-verified">
              FILA LIVRE
            </p>
            <p className="mt-1 text-body text-text-meta">
              Nenhuma varredura pendente ou em execução{filterOrg ? " para este cliente" : ""}.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left tabular-nums">
              <thead className="border-b border-void-700 bg-void-850">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                    ALVO
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                    CLIENTE
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                    ESTADO
                  </th>
                  <th scope="col" className="px-3 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400">
                    PERFIL
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-right font-mono text-micro font-medium uppercase text-alabaster-400">
                    TEMPO
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-void-700">
                {runs.map((run) => {
                  const stale = isQueueStale(run.ageSeconds);
                  return (
                    <tr
                      key={run.id}
                      className={`transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850 ${
                        stale ? "bg-ember-wash/40" : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-mono text-body text-alabaster-100">
                          {run.target}
                        </div>
                        <div className="font-mono text-micro text-text-meta">
                          run {run.id.slice(0, 8)}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => onOpenOrgId(run.orgId)}
                          className="cursor-pointer text-left font-text text-body text-alabaster-300 transition-colors hover-fine:text-ember-text"
                        >
                          {run.orgName}
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <Badge severity={run.state === "running" ? "warn" : "info"}>
                          {run.state}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 font-mono text-micro uppercase text-alabaster-300">
                        {run.profile}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-body font-semibold whitespace-nowrap">
                        <span className={stale ? "text-ember-text" : "text-alabaster-100"}>
                          {formatPendingAge(run.ageSeconds)}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {hasMore ? (
          <div className="flex items-center justify-end border-t border-void-700 px-4 py-3">
            <Button
              variant="outline"
              size="sm"
              loading={loadingMore}
              onClick={onLoadMore}
            >
              Carregar mais
            </Button>
          </div>
        ) : null}
      </Frame>
    </section>
  );
}
