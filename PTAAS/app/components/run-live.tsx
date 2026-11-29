"use client";

import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { LogEntry, PhaseStatus, RunItem, RunPhase } from "@/app/(app)/mock";

export interface RunLiveProps {
  initialRun: RunItem;
}

const STATUS_BADGE: Record<PhaseStatus, { severity: "ok" | "warn" | "crit" | "low"; label: string }> = {
  done: { severity: "ok", label: "DONE" },
  running: { severity: "warn", label: "RUNNING" },
  pending: { severity: "low", label: "PENDING" },
  error: { severity: "crit", label: "ERROR" },
};

function nowTimestamp(): string {
  const d = new Date();
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const ss = String(d.getUTCSeconds()).padStart(2, "0");
  const ms = String(d.getUTCMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

const SIM_MESSAGES: Record<RunPhase["id"], string[]> = {
  E0: ["TXT DNS revalidado sem alterações"],
  E1: ["Mapeamento de rotas concluído"],
  E2: [
    "Testando replay de token expirado em GET /v1/sessions",
    "Verificando isolamento RLS em /v1/tenants/{id}/invoices",
  ],
  E3: [
    "Probe SQLi parametrizado em POST /v1/ledger/search (limpo)",
    "Sonda SSRF em POST /v1/webhooks/test bloqueada por EGRESS-ACL",
  ],
  E4: [
    "Execução paralela (8x) em POST /v1/pix/debit — lock atómico confirmado",
    "Teste de idempotência Idempotency-Key passou",
  ],
  E5: [
    "A gerar provas determinísticas SHA-256",
    "Pacote de evidência selado e disponível em /findings",
  ],
};

interface SimState {
  phases: RunPhase[];
  logs: LogEntry[];
  logIds: number[];
  tick: number;
}

function createInitialState(run: RunItem): SimState {
  return {
    phases: run.phases.map((p) => ({ ...p })),
    logs: [...run.logs],
    logIds: run.logs.map((_, i) => i),
    tick: 0,
  };
}

// Entrada em stagger e pulso de estado — só transform/opacity, e apenas
// quando o utilizador não pede movimento reduzido (guarda no @media).
const MOTION_STYLE = `
@media (prefers-reduced-motion: no-preference) {
  @keyframes prf-rise {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  @keyframes prf-pulse {
    0%, 100% { opacity: 0.35; transform: scale(0.75); }
    50% { opacity: 1; transform: scale(1); }
  }
  .prf-rise { animation: prf-rise 320ms cubic-bezier(0.16, 1, 0.3, 1) both; }
  .prf-pulse { animation: prf-pulse 1.6s ease-in-out infinite; }
}
`;

export function RunLive({ initialRun }: RunLiveProps) {
  const [sim, setSim] = useState<SimState>(() => createInitialState(initialRun));
  const [paused, setPaused] = useState(false);
  const logBoxRef = useRef<HTMLDivElement | null>(null);

  const isFinished = sim.phases.every((p) => p.status === "done" || p.status === "error");

  useEffect(() => {
    if (paused || isFinished) return;

    const timer = window.setInterval(() => {
      setSim((prev) => {
        const tick = prev.tick + 1;
        const nextPhases = prev.phases.map((p) => ({ ...p }));
        const runningIdx = nextPhases.findIndex((p) => p.status === "running");

        if (runningIdx === -1) {
          const firstPending = nextPhases.findIndex((p) => p.status === "pending");
          if (firstPending === -1) return prev;
          const target = nextPhases[firstPending];
          if (target) target.status = "running";
          return { ...prev, phases: nextPhases, tick };
        }

        const current = nextPhases[runningIdx];
        if (!current) return prev;

        current.requests += 42 + ((tick * 17) % 35);
        current.endpoints += tick % 2 === 0 ? 3 : 1;
        if (tick % 5 === 0 && current.id !== "E0" && current.id !== "E5") {
          current.findings += 1;
        }

        if (tick % 3 === 0) {
          current.status = "done";
          const nextPhase = nextPhases[runningIdx + 1];
          if (nextPhase && nextPhase.status === "pending") {
            nextPhase.status = "running";
          }
        }

        const msgs = SIM_MESSAGES[current.id];
        const msg = msgs[tick % msgs.length] ?? `${current.name}: verificação em curso`;
        const nextLogs: LogEntry[] = [
          ...prev.logs.slice(-39),
          {
            ts: nowTimestamp(),
            phase: current.id,
            level: tick % 5 === 0 ? "warn" : "info",
            msg,
          },
        ];
        const nextLogIds: number[] = [...prev.logIds.slice(-39), initialRun.logs.length + tick];

        return { phases: nextPhases, logs: nextLogs, logIds: nextLogIds, tick };
      });
    }, 1100);

    return () => window.clearInterval(timer);
  }, [paused, isFinished]);

  useEffect(() => {
    const box = logBoxRef.current;
    if (box) {
      box.scrollTop = box.scrollHeight;
    }
  }, [sim.logs]);

  const handleReset = () => {
    setSim(createInitialState(initialRun));
    setPaused(false);
  };

  // Stagger fixo só no lote inicial de logs; entradas novas entram sem atraso.
  const initialLogCount = initialRun.logs.length;

  const totalReq = sim.phases.reduce((acc, p) => acc + p.requests, 0);
  const totalEp = sim.phases.reduce((acc, p) => acc + p.endpoints, 0);
  const totalFind = sim.phases.reduce((acc, p) => acc + p.findings, 0);

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]">
      <style dangerouslySetInnerHTML={{ __html: MOTION_STYLE }} />

      {/* Timeline vertical E0-E5 */}
      <section aria-labelledby="phases-heading" className="border border-line bg-ink-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 id="phases-heading" className="font-mono text-xs uppercase tracking-wider text-text">
            Pipeline de Execução (E0–E5)
          </h2>
          <div className="flex items-center gap-4 font-mono text-xs text-text-dim tabular-nums">
            <span>REQ: <strong className="text-text">{totalReq}</strong></span>
            <span>EP: <strong className="text-text">{totalEp}</strong></span>
            <span>ACHADOS: <strong className="text-ember">{totalFind}</strong></span>
          </div>
        </div>

        <ol className="divide-y divide-line">
          {sim.phases.map((phase, idx) => {
            const st = STATUS_BADGE[phase.status];
            const running = phase.status === "running";
            return (
              <li
                key={phase.id}
                style={{ animationDelay: `${Math.min(idx, 8) * 60}ms` }}
                className={[
                  "prf-rise relative grid grid-cols-[52px_minmax(0,1fr)] gap-3 px-4 py-3 font-mono text-xs",
                  running ? "bg-ink-3" : "",
                ].join(" ")}
              >
                {running ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-0.5 bg-ember"
                  />
                ) : null}
                <div className="flex flex-col items-start gap-1">
                  {running ? (
                    <span
                      aria-hidden="true"
                      className="prf-pulse inline-block h-1.5 w-1.5 bg-ember-hot"
                    />
                  ) : null}
                  <span
                    className={[
                      "inline-flex h-6 w-10 items-center justify-center border font-medium tabular-nums",
                      running
                        ? "border-ember-hot text-ember-hot"
                        : phase.status === "done"
                          ? "border-ok/40 text-ok"
                          : phase.status === "error"
                            ? "border-crit/40 text-crit"
                            : "border-line text-text-dim",
                    ].join(" ")}
                  >
                    {phase.id}
                  </span>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-text">{phase.name}</span>
                    <Badge severity={st.severity}>{st.label}</Badge>
                  </div>
                  <p className="text-text-dim">{phase.detail}</p>
                  <div className="flex flex-wrap gap-4 pt-0.5 text-text-dim tabular-nums">
                    <span>req={phase.requests}</span>
                    <span>ep={phase.endpoints}</span>
                    <span className={phase.findings > 0 ? "text-crit" : ""}>
                      achados={phase.findings}
                    </span>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </section>

      {/* Terminal curto com timestamp mono */}
      <section aria-labelledby="term-heading" className="flex flex-col border border-line bg-ink-2">
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <h2 id="term-heading" className="font-mono text-xs uppercase tracking-wider text-text">
            Telemetria do Motor
          </h2>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setPaused((v) => !v)}
              disabled={isFinished}
            >
              {paused ? "Retomar" : "Pausar"}
            </Button>
            <Button size="sm" variant="ghost" onClick={handleReset}>
              Reiniciar
            </Button>
          </div>
        </div>

        <div
          ref={logBoxRef}
          role="log"
          aria-live="polite"
          className="h-96 overflow-y-auto bg-ink p-3 font-mono text-xs leading-5"
        >
          {sim.logs.map((entry, idx) => (
            <div
              key={sim.logIds[idx] ?? idx}
              style={{
                animationDelay:
                  idx < initialLogCount ? `${Math.min(idx, 8) * 50}ms` : undefined,
              }}
              className="prf-rise flex gap-2 py-0.5"
            >
              <span className="shrink-0 text-text-dim tabular-nums">{entry.ts}</span>
              <span className="shrink-0 text-ember">[{entry.phase}]</span>
              <span
                className={
                  entry.level === "crit"
                    ? "text-crit"
                    : entry.level === "warn"
                      ? "text-warn"
                      : "text-text"
                }
              >
                {entry.msg}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
