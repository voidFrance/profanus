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

export function OwnershipBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <StatusMark kind="verified">Posse verificada</StatusMark>
  ) : (
    <StatusMark kind="pending">Posse pendente</StatusMark>
  );
}
