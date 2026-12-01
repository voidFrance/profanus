import type { RunState } from "@/lib/queries/shared";

/**
 * Exit code de terminal para runs terminais: `exit 0` em verde de estado,
 * `exit N` em vermelho de erro — saída de comando, nunca cor de UI
 * (regra do DESIGN.md: verde só como output de terminal).
 * Texto real (selecionável e lido por leitores de ecrã), não ::after com
 * attr(). Estados não terminais não têm exit: runExitCode devolve null e
 * a linha mostra só o RunStatus.
 *
 * A BD não guarda exit code; o mapeamento é semântico (done=0, error=1).
 * Quando o motor passar a reportar o código real, trocar por `run.exitCode`.
 */
export function runExitCode(state: RunState): number | null {
  if (state === "done") return 0;
  if (state === "error") return 1;
  return null;
}

export function ExitChip({ code, ok }: { code: number; ok: boolean }) {
  return (
    <span
      data-exit={code}
      className={`font-mono text-micro uppercase tabular-nums ${
        ok ? "text-state-verified" : "text-state-error"
      }`}
    >
      exit {code}
    </span>
  );
}
