"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { TelemetryLevel, TelemetryLine } from "@/app/(app)/runs/_components/run-model";

/** Nível como texto colorido numa coluna fixa, como nos visualizadores de log. */
const LEVEL: Record<TelemetryLevel, { text: string; cls: string }> = {
  INFO: { text: "info", cls: "text-alabaster-400" },
  OK: { text: "ok", cls: "text-state-verified" },
  ERR: { text: "erro", cls: "text-state-error" },
};

type CopyState = "idle" | "ok" | "fail";

/** Telemetria do run em formato de terminal; as linhas chegam já derivadas do servidor. */
export function TelemetryPanel({
  lines,
  live = false,
}: {
  lines: TelemetryLine[];
  live?: boolean;
}) {
  const logRef = useRef<HTMLDivElement>(null);
  const [follow, setFollow] = useState(true);
  const [copy, setCopy] = useState<CopyState>("idle");
  const isEmpty = lines.length === 0;

  useEffect(() => {
    if (!follow) return;
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [lines, follow]);

  useEffect(() => {
    if (copy === "idle") return;
    const timer = window.setTimeout(() => setCopy("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  async function copyLog() {
    if (isEmpty) return;
    const text = lines.map((line) => `${line.time} ${LEVEL[line.level].text} ${line.message}`).join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopy("ok");
    } catch {
      setCopy("fail");
    }
  }

  return (
    <section
      aria-labelledby="telemetry-title"
      className="overflow-hidden border border-void-700 bg-surface-base"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 bg-void-900 px-4 py-3">
        <div className="flex items-center gap-2.5">
          {live ? (
            <span
              aria-hidden="true"
              className="size-1.5 animate-pulse bg-state-running motion-reduce:animate-none"
            />
          ) : null}
          <h2 id="telemetry-title" className="text-body font-medium text-alabaster-100">
            Telemetria
          </h2>
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            {lines.length} {lines.length === 1 ? "evento" : "eventos"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isEmpty}
            onClick={() => setFollow((value) => !value)}
          >
            {follow ? "Pausar" : "Retomar"}
          </Button>
          <Button variant="outline" size="sm" disabled={isEmpty} onClick={copyLog}>
            <Icon name={copy === "ok" ? "check" : "copy"} className="size-3.5" />
            {copy === "ok" ? "Copiado" : copy === "fail" ? "Falhou" : "Copiar log"}
          </Button>
        </div>
      </header>

      <div
        ref={logRef}
        role="log"
        aria-label="Log de telemetria da varredura"
        aria-live="off"
        className="h-[360px] overflow-y-auto px-4 py-3 font-mono text-micro leading-[1.75] tabular-nums"
      >
        {isEmpty ? (
          <p className="text-alabaster-400">
            {live ? "Aguardando eventos do motor…" : "Sem eventos de fase registrados."}
          </p>
        ) : (
          <ol>
            {lines.map((line) => (
              <li
                key={line.id}
                className="grid grid-cols-[auto_4ch_minmax(0,1fr)] items-baseline gap-x-3 px-1 hover-fine:bg-void-850"
              >
                <span className="tabular-nums text-alabaster-400/80">{line.time}</span>
                <span className={LEVEL[line.level].cls}>{LEVEL[line.level].text}</span>
                <span className="min-w-0 break-words text-alabaster-100">{line.message}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
