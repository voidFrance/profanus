import type { ReactNode } from "react";
import { Frame } from "@/components/hud/frame";
import { Skeleton } from "@/components/ui/skeleton";
import { formatUtc } from "@/lib/queries/format";
import {
  formatInt,
  formatPendingAge,
  formatPendingNote,
  isQueueStale,
  normalizeRunsByState,
  type AdminOverviewData,
} from "../_lib/format";

export interface OverviewStripProps {
  overview: AdminOverviewData | null;
  loading: boolean;
  refreshing?: boolean | undefined;
}

interface MetricCell {
  label: string;
  value: string;
  note: string;
}

const SKELETON_CELLS = [0, 1, 2, 3, 4, 5] as const;

export function OverviewStrip({
  overview,
  loading,
  refreshing = false,
}: OverviewStripProps) {
  const isBusy = loading || refreshing;
  const stale =
    overview !== null ? isQueueStale(overview.oldestPendingSeconds) : false;

  let frameMeta: ReactNode;
  if (loading && !overview) {
    frameMeta = "CARREGANDO...";
  } else if (overview !== null && stale) {
    frameMeta = (
      <span className="inline-flex flex-wrap items-center justify-end gap-2">
        <span className="inline-flex items-center gap-1.5 text-ember-text">
          <span aria-hidden="true" className="size-1.5 bg-ember" />
          FILA ACIMA DE 15 MIN
        </span>
        <span aria-hidden="true" className="text-void-600">
          ·
        </span>
        <time dateTime={overview.generatedAt}>
          {formatUtc(overview.generatedAt)}
        </time>
      </span>
    );
  } else if (overview !== null) {
    frameMeta = (
      <time dateTime={overview.generatedAt}>
        {formatUtc(overview.generatedAt)}
      </time>
    );
  } else {
    frameMeta = "SEM LEITURA";
  }

  let body: ReactNode;
  if (loading && !overview) {
    body = (
      <div role="status" aria-live="polite" aria-busy="true">
        <span className="sr-only">Carregando visão geral do sistema.</span>
        <div className="grid grid-cols-2 gap-px bg-void-700 md:grid-cols-3 lg:grid-cols-6">
          {SKELETON_CELLS.map((index) => (
            <div key={index} className="min-w-0 bg-void-900 px-4 py-4">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-2 h-7 w-20" />
              <Skeleton className="mt-2 h-3 w-28" />
            </div>
          ))}
        </div>
      </div>
    );
  } else if (overview !== null) {
    const pendingSecondsExact = Number.isFinite(overview.oldestPendingSeconds)
      ? Math.max(0, Math.floor(overview.oldestPendingSeconds))
      : 0;

    const { entries, total } = normalizeRunsByState(overview.runsByState);
    const runsStateNote =
      entries.length === 0
        ? "sem registros"
        : entries.length === 1
          ? "1 estado"
          : `${formatInt(entries.length)} estados`;

    const neutralCells: readonly MetricCell[] = [
      {
        label: "VARREDURAS 24H",
        value: formatInt(overview.runs24h),
        note: "últimas 24h",
      },
      {
        label: "CRÉDITOS 24H",
        value: formatInt(overview.creditsSettled24h),
        note: "créditos liquidados",
      },
      {
        label: "ORGANIZAÇÕES",
        value: formatInt(overview.orgs),
        note: "cadastradas",
      },
      {
        label: "USUÁRIOS",
        value: formatInt(overview.users),
        note: "cadastrados",
      },
      {
        label: "RUNS NO TOTAL",
        value: formatInt(total),
        note: runsStateNote,
      },
    ];

    body = (
      <dl className="grid grid-cols-2 gap-px bg-void-700 md:grid-cols-3 lg:grid-cols-6">
        <div
          className={
            stale
              ? "min-w-0 border-t-2 border-t-ember bg-ember-wash px-4 py-4"
              : "min-w-0 bg-void-900 px-4 py-4"
          }
        >
          <dt className={stale ? "hud-micro text-ember-text" : "hud-micro"}>
            {stale ? (
              <span
                aria-hidden="true"
                className="mr-1.5 inline-block size-1.5 bg-ember align-middle"
              />
            ) : null}
            FILA MAIS ANTIGA
          </dt>
          <dd
            title={`${pendingSecondsExact} segundos`}
            className={`mt-2 font-mono text-h2 font-bold leading-none tabular-nums ${
              stale ? "text-ember-text" : "text-alabaster-100"
            }`}
          >
            {formatPendingAge(overview.oldestPendingSeconds)}
          </dd>
          <dd
            className={`mt-2 font-mono text-micro tabular-nums ${
              stale ? "uppercase text-ember-text" : "text-alabaster-400"
            }`}
          >
            {formatPendingNote(overview.oldestPendingSeconds)}
          </dd>
        </div>

        {neutralCells.map((cell) => (
          <div key={cell.label} className="min-w-0 bg-void-900 px-4 py-4">
            <dt className="hud-micro">{cell.label}</dt>
            <dd className="mt-2 font-mono text-h2 font-bold leading-none tabular-nums text-alabaster-100">
              {cell.value}
            </dd>
            <dd className="mt-2 font-mono text-micro tabular-nums text-alabaster-400">
              {cell.note}
            </dd>
          </div>
        ))}
      </dl>
    );
  } else {
    body = (
      <div className="bg-void-900 px-4 py-5 font-text text-body text-alabaster-400">
        Sem leitura disponível no momento.
      </div>
    );
  }

  return (
    <section
      aria-labelledby="admin-overview-heading"
      aria-busy={isBusy ? true : undefined}
    >
      <Frame
        variant="flush"
        header={<span id="admin-overview-heading">/01  VISÃO GERAL DO SISTEMA</span>}
        meta={frameMeta}
      >
        {body}
      </Frame>
    </section>
  );
}
