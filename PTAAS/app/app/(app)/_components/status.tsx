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

/** Varredura em curso: eos-icons `loading` (MIT, via ThinkUI), SMIL — zero JS. */
function RunningSpinner() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="mr-1.5 inline-block size-3 align-[-2px]">
      <path
        fill="currentColor"
        opacity=".35"
        d="M12 2A10 10 0 1 0 22 12A10 10 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8A8 8 0 0 1 12 20Z"
      />
      <path fill="currentColor" d="M20 12h2A10 10 0 0 0 12 2V4A8 8 0 0 1 20 12Z">
        <animateTransform
          attributeName="transform"
          dur="1s"
          from="0 12 12"
          repeatCount="indefinite"
          to="360 12 12"
          type="rotate"
        />
      </path>
    </svg>
  );
}

export function RunStatus({ state }: { state: RunState }) {
  const meta = RUN_META[state];
  return (
    <Badge severity={meta.severity}>
      {state === "running" ? <RunningSpinner /> : null}
      {meta.label}
    </Badge>
  );
}

export function PhaseStatus({ state }: { state: RunState }) {
  const meta = PHASE_META[state];
  return (
    <Badge severity={meta.severity}>
      {state === "running" ? <RunningSpinner /> : null}
      {meta.label}
    </Badge>
  );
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
