import type { RunPhaseItem } from "@/lib/queries/runs";
import { PhaseStatus } from "@/app/(app)/_components/status";
import {
  DataTable,
  DataTbody,
  DataTd,
  DataTh,
  DataThead,
  DataTr,
} from "@/app/(app)/_components/table";
import {
  clockUtc,
  counterPairs,
  formatMs,
  phaseDurationMs,
  readablePhase,
} from "@/app/(app)/runs/_components/run-model";
import { toDate } from "@/lib/queries/format";

const BAR_CLASS: Record<RunPhaseItem["state"], string> = {
  pending: "bg-ember",
  running: "bg-state-running",
  done: "bg-ember",
  error: "bg-state-error",
};

/** Linha do tempo das fases: horário UTC, duração, barra relativa à fase mais longa e contadores reais. */
export function PhaseTimeline({ phases, now }: { phases: RunPhaseItem[]; now: number }) {
  const rows = phases.map((phase) => ({
    phase,
    identity: readablePhase(phase.name, phase.ordinal),
    ms: phaseDurationMs(phase, now),
  }));
  const longest = Math.max(0, ...rows.map((row) => row.ms ?? 0));

  return (
    <DataTable aria-label="Linha do tempo das fases" minWidth={860}>
      <DataThead>
        <DataTr>
          <DataTh>Fase</DataTh>
          <DataTh>Estado</DataTh>
          <DataTh>Início (UTC)</DataTh>
          <DataTh>Duração</DataTh>
          <DataTh>Proporção</DataTh>
          <DataTh>Contadores</DataTh>
        </DataTr>
      </DataThead>
      <DataTbody>
        {rows.map(({ phase, identity, ms }) => {
          const start = toDate(phase.startedAt);
          const pairs = counterPairs(phase);
          const ratio = ms !== null && longest > 0 ? ms / longest : 0;
          return (
            <DataTr key={phase.id}>
              <DataTd>
                <span className="inline-flex items-center gap-2">
                  <span className="text-[13px] font-medium text-alabaster-100">{identity.label}</span>
                  {identity.code ? (
                    <span className="rounded-[4px] border border-border-hairline px-1 py-px font-mono text-[10px] tracking-[0.08em] text-alabaster-400">
                      {identity.code}
                    </span>
                  ) : null}
                </span>
              </DataTd>
              <DataTd>
                <PhaseStatus state={phase.state} />
              </DataTd>
              <DataTd className="font-mono text-[12px] tabular-nums text-alabaster-300">
                {start ? clockUtc(start) : "—"}
              </DataTd>
              <DataTd className="whitespace-nowrap text-xs tabular-nums text-alabaster-100">
                {formatMs(ms)}
              </DataTd>
              <DataTd>
                <div
                  aria-hidden="true"
                  className="relative h-1.5 w-40 max-w-full overflow-hidden rounded-[2px] bg-surface-interactive"
                >
                  {ratio > 0 ? (
                    <span
                      className={`absolute inset-0 origin-left ${BAR_CLASS[phase.state]}`}
                      style={{ transform: `scaleX(${ratio})` }}
                    />
                  ) : null}
                </div>
              </DataTd>
              <DataTd>
                {pairs.length > 0 ? (
                  <ul className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums">
                    {pairs.map((pair) => (
                      <li key={pair.key}>
                        <span className="text-alabaster-400">{pair.key} </span>
                        <span
                          className={
                            pair.key === "errors" && pair.value > 0
                              ? "text-sev-critical"
                              : "text-alabaster-100"
                          }
                        >
                          {pair.value}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-xs text-alabaster-400">—</span>
                )}
              </DataTd>
            </DataTr>
          );
        })}
      </DataTbody>
    </DataTable>
  );
}
