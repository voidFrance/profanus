import { SeverityMark, StatusMark, type StatusKind } from "@/components/ui/status-mark";
import type { FindingSeverity, RunState } from "@/lib/queries/shared";

/**
 * Estados e severidades do console: glifo vetorial + palavra em caixa
 * normal, sem pílula à volta. Uma só fonte para todas as telas.
 */

const RUN_META: Record<RunState, { label: string; kind: StatusKind }> = {
  pending: { label: "Agendada", kind: "queued" },
  running: { label: "Em curso", kind: "running" },
  done: { label: "Concluída", kind: "done" },
  error: { label: "Falhou", kind: "error" },
};

const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  crit: "Crítica",
  high: "Alta",
  med: "Média",
  low: "Baixa",
};

/** Run marcado "em curso" que passou do limite sem notícias do worker (ver isRunUnresponsive). */
export function StalledRunStatus({ startedAt }: { startedAt: Date | string | null }) {
  const since = startedAt ? new Date(startedAt).toISOString() : undefined;
  return (
    <StatusMark kind="stalled">
      <span title={since ? `Em curso desde ${since.slice(0, 16).replace("T", " ")} UTC, sem resposta do motor` : undefined}>
        Sem resposta
      </span>
    </StatusMark>
  );
}

export function RunStatus({ state }: { state: RunState }) {
  const meta = RUN_META[state];
  return <StatusMark kind={meta.kind}>{meta.label}</StatusMark>;
}

export function PhaseStatus({ state }: { state: RunState }) {
  const meta = RUN_META[state];
  return <StatusMark kind={meta.kind}>{meta.label}</StatusMark>;
}

export function SeverityBadge({ severity }: { severity: FindingSeverity }) {
  return <SeverityMark kind={severity}>{SEVERITY_LABEL[severity]}</SeverityMark>;
}

/** compact: abaixo de 640px fica só o glifo; o rótulo continua para leitores de tela. */
export function OwnershipBadge({ verified, compact = false }: { verified: boolean; compact?: boolean }) {
  const labelClassName = compact ? "sr-only sm:not-sr-only" : "";
  return verified ? (
    <StatusMark kind="verified" labelClassName={labelClassName}>Posse verificada</StatusMark>
  ) : (
    <StatusMark kind="pending" labelClassName={labelClassName}>Posse pendente</StatusMark>
  );
}
