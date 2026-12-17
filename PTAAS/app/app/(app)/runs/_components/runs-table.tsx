import Link from "next/link";
import type { Route } from "next";
import { DataTable, DataTbody, DataTd, DataTh, DataThead, DataTr } from "@/app/(app)/_components/table";
import { RunStatus, StalledRunStatus } from "@/app/(app)/_components/status";
import { ExitChip, runExitCode } from "@/components/fx/exit-chip";
import { CallChip } from "@/components/ui/call-chip";
import { formatDetected, formatDuration } from "@/lib/queries/format";
import { isRunUnresponsive } from "@/lib/queries/shared";
import type { RunListItem } from "@/lib/queries/runs";
import { verdictOf } from "@/lib/verdict";
import { ModeMark, SeverityCells, VerdictMark } from "./run-summary";

type RunRow = RunListItem;

/**
 * Lista de varreduras em tabela. Uma so fonte para a pagina /runs e para o
 * painel: `compact` tira o modo e o estado e deixa o que o cliente le numa
 * tela inicial — alvo, veredito, achados e duracao.
 */
export function RunsTable({
  runs,
  now,
  variant = "full",
}: {
  runs: readonly RunRow[];
  /** Relogio da requisicao, para detectar run travado sem hidratar no cliente. */
  now: number;
  variant?: "full" | "compact";
}) {
  const compact = variant === "compact";

  return (
    <DataTable aria-label="Lista de varreduras" minWidth={compact ? 620 : 1040}>
      <DataThead>
        <DataTr>
          <DataTh>Alvo</DataTh>
          {compact ? null : <DataTh>Modo</DataTh>}
          {compact ? null : <DataTh>Estado</DataTh>}
          <DataTh>Veredito</DataTh>
          <DataTh>Achados</DataTh>
          {compact ? null : <DataTh>Início</DataTh>}
          <DataTh>Duração</DataTh>
        </DataTr>
      </DataThead>
      <DataTbody>
        {runs.map((run) => {
          const exitCode = runExitCode(run.counters);
          const stalled = isRunUnresponsive(run.state, run.startedAt, now);
          const verdict = verdictOf({
            state: run.state,
            sev: run.sev,
            coverageGaps: run.coverageGaps,
          });

          return (
            <DataTr
              key={run.id}
              className="relative h-12 active:bg-void-800 has-[:focus-visible]:bg-void-850"
            >
              <DataTd className="max-w-64 py-0">
                <Link
                  href={`/runs/${run.id}` as Route}
                  title={run.assetValue}
                  className="block truncate text-body font-medium text-alabaster-100 after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ember"
                >
                  {run.assetValue}
                </Link>
              </DataTd>

              {compact ? null : (
                <DataTd className="py-0">
                  <ModeMark mode={run.mode} />
                </DataTd>
              )}

              {compact ? null : (
                <DataTd className="py-0">
                  <span className="flex items-center gap-2.5">
                    {stalled ? (
                      <StalledRunStatus startedAt={run.startedAt} />
                    ) : run.state === "running" ? (
                      <CallChip
                        status="running"
                        name="varredura"
                        startedAt={run.startedAt ? new Date(run.startedAt).toISOString() : null}
                      />
                    ) : (
                      <RunStatus state={run.state} />
                    )}
                    {exitCode === null ? null : <ExitChip code={exitCode} />}
                  </span>
                </DataTd>
              )}

              <DataTd className="py-0">
                <VerdictMark verdict={verdict} />
              </DataTd>

              <DataTd className="py-0 text-micro">
                <SeverityCells sev={run.sev} />
              </DataTd>

              {compact ? null : (
                <DataTd className="whitespace-nowrap py-0 text-micro text-alabaster-300 tabular-nums">
                  {formatDetected(run.startedAt)}
                </DataTd>
              )}

              <DataTd className="whitespace-nowrap py-0 font-mono text-micro text-alabaster-300 tabular-nums">
                {formatDuration(run.startedAt, run.finishedAt)}
              </DataTd>
            </DataTr>
          );
        })}
      </DataTbody>
    </DataTable>
  );
}
