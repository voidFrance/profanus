import { Badge } from "@/components/ui/badge";
import type { BadgeSeverity } from "@/components/ui/badge";
import type { FindingSeverity, RunState } from "@/lib/queries/shared";

const RUN_META: Record<RunState, { label: string; severity: BadgeSeverity }> = {
  pending: { label: "Na fila", severity: "low" },
  running: { label: "Em curso", severity: "warn" },
  done: { label: "Concluído", severity: "ok" },
  error: { label: "Erro", severity: "crit" },
};

const PHASE_META: Record<RunState, { label: string; severity: BadgeSeverity }> = {
  pending: { label: "Na fila", severity: "low" },
  running: { label: "Em curso", severity: "warn" },
  done: { label: "Concluída", severity: "ok" },
  error: { label: "Erro", severity: "crit" },
};

const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  crit: "Crítica",
  high: "Alta",
  med: "Média",
  low: "Baixa",
};

export function RunStatus({ state }: { state: RunState }) {
  const meta = RUN_META[state];
  return <Badge severity={meta.severity}>{meta.label}</Badge>;
}

export function PhaseStatus({ state }: { state: RunState }) {
  const meta = PHASE_META[state];
  return <Badge severity={meta.severity}>{meta.label}</Badge>;
}

export function SeverityBadge({ severity }: { severity: FindingSeverity }) {
  return <Badge severity={severity}>{SEVERITY_LABEL[severity]}</Badge>;
}

export function OwnershipBadge({ verified }: { verified: boolean }) {
  return verified ? (
    <Badge severity="ok">Verificado</Badge>
  ) : (
    <Badge severity="warn">Pendente</Badge>
  );
}
