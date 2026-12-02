import type { RunState } from "@/lib/queries/shared";

/**
 * Exit code de terminal: `exit 0` em verde de estado, `exit N` em vermelho de
 * erro — saída de comando, nunca cor de UI (DESIGN.md: verde só como output
 * de terminal). Texto real, selecionável e lido por leitores de ecrã.
 *
 * Só mostra o código que o motor reportou (`counters.engine_exit_code`, gravado
 * pelo worker). Sem código, ou -1 (o motor nem chegou a sair: spawn falhou,
 * timeout, worker perdido), devolve null e a linha mostra só o estado.
 */
export function runExitCode(counters: Record<string, number> | null | undefined): number | null {
  const code = counters?.engine_exit_code;
  return Number.isInteger(code) && (code as number) >= 0 ? (code as number) : null;
}

export function ExitChip({ code }: { code: number }) {
  const ok = code === 0;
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
