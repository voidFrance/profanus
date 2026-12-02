import type { ReactNode } from "react";
import { Frame } from "@/components/hud/frame";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInt, normalizeRunsByState } from "../_lib/format";

export interface RunsByStateCardProps {
  runsByState: Record<string, number> | null;
  loading: boolean;
}

const SKELETON_ROWS = [
  { id: 0, labelWidth: "w-28" },
  { id: 1, labelWidth: "w-24" },
  { id: 2, labelWidth: "w-32" },
  { id: 3, labelWidth: "w-20" },
] as const;

export function RunsByStateCard({
  runsByState,
  loading,
}: RunsByStateCardProps) {
  const normalized =
    runsByState !== null ? normalizeRunsByState(runsByState) : null;
  const entries = normalized?.entries ?? [];
  const total = normalized?.total ?? 0;

  let metaLabel: string;
  if (loading && runsByState === null) {
    metaLabel = "CARREGANDO...";
  } else if (runsByState === null) {
    metaLabel = "SEM LEITURA";
  } else if (entries.length === 0) {
    metaLabel = "SEM REGISTROS";
  } else if (entries.length === 1) {
    metaLabel = "1 ESTADO";
  } else {
    metaLabel = `${formatInt(entries.length)} ESTADOS`;
  }

  let body: ReactNode;
  if (loading && runsByState === null) {
    body = (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Carregando runs por estado</span>
        <div className="divide-y divide-void-700">
          {SKELETON_ROWS.map((row) => (
            <div
              key={row.id}
              className="flex h-10 items-center justify-between gap-4 px-4"
            >
              <Skeleton className={`h-3.5 ${row.labelWidth}`} />
              <Skeleton className="h-3.5 w-10" />
            </div>
          ))}
        </div>
      </div>
    );
  } else if (runsByState === null) {
    body = (
      <div className="px-4 py-8 text-body text-alabaster-400">
        Sem leitura disponível no momento.
      </div>
    );
  } else if (entries.length === 0) {
    body = (
      <div className="px-4 py-8 text-body text-alabaster-400">
        Nenhum run registrado no estado atual.
      </div>
    );
  } else {
    body = (
      <table
        aria-label="Runs por estado"
        className="w-full table-fixed border-collapse text-left tabular-nums"
      >
        <thead className="border-b border-void-700 bg-void-850">
          <tr>
            <th
              scope="col"
              className="w-[70%] px-4 py-2.5 font-mono text-micro font-medium uppercase text-alabaster-400"
            >
              ESTADO
            </th>
            <th
              scope="col"
              className="w-[30%] px-4 py-2.5 text-right font-mono text-micro font-medium uppercase text-alabaster-400"
            >
              CONTAGEM
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-void-700">
          {entries.map((entry) => (
            <tr
              key={entry.state}
              className="h-10 transition-colors duration-(--motion-dur-1) ease-smooth hover-fine:bg-void-850"
            >
              <td className="px-4">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 bg-void-600"
                  />
                  <span
                    className="min-w-0 truncate font-mono text-body text-alabaster-100"
                    title={entry.state}
                  >
                    {entry.state}
                  </span>
                </div>
              </td>
              <td className="px-4 text-right font-mono text-body font-semibold whitespace-nowrap text-alabaster-100">
                {formatInt(entry.count)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t border-void-600 bg-void-850">
          <tr className="h-10">
            <th
              scope="row"
              className="hud-micro px-4 text-left text-alabaster-300"
            >
              TOTAL
            </th>
            <td className="px-4 text-right font-mono text-body font-bold whitespace-nowrap text-alabaster-100">
              {formatInt(total)}
            </td>
          </tr>
        </tfoot>
      </table>
    );
  }

  return (
    <section aria-labelledby="admin-runs-state-heading">
      <Frame
        variant="flush"
        header={<span id="admin-runs-state-heading">/02  RUNS POR ESTADO</span>}
        meta={metaLabel}
      >
        {body}
      </Frame>
    </section>
  );
}
