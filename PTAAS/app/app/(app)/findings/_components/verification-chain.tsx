export interface GateEntry {
  name: string;
  pass: boolean;
  reason: string;
}

/** Lê `detail.gate_log` ({ nome: { pass, reason } }); `null` quando ausente ou inválido. */
export function parseGateLog(raw: unknown): GateEntry[] | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const entries: GateEntry[] = [];
  for (const [name, value] of Object.entries(raw)) {
    if (!value || typeof value !== "object") continue;
    const gate = value as Record<string, unknown>;
    if (typeof gate.pass !== "boolean") continue;
    entries.push({
      name,
      pass: gate.pass,
      reason: typeof gate.reason === "string" ? gate.reason.trim() : "",
    });
  }
  return entries.length > 0 ? entries : null;
}

/** Cadeia de verificação: uma linha por filtro do motor, com passou/falhou e motivo. */
export function VerificationChain({ gates }: { gates: GateEntry[] }) {
  return (
    <ol className="space-y-0">
      {gates.map((gate, index) => (
        <li key={gate.name} className="relative flex gap-3 pb-5 last:pb-0">
          {index < gates.length - 1 ? (
            <span
              aria-hidden="true"
              className="absolute left-[9px] top-6 bottom-0 w-px bg-border-hairline"
            />
          ) : null}
          <span
            aria-hidden="true"
            className={[
              "relative z-[1] mt-0.5 flex size-[19px] shrink-0 items-center justify-center rounded-[4px] border font-mono text-[11px] leading-none",
              gate.pass
                ? "border-state-verified/35 bg-state-verified/12 text-state-verified"
                : "border-state-error/35 bg-state-error/12 text-state-error",
            ].join(" ")}
          >
            {gate.pass ? "✓" : "✗"}
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[12px] text-alabaster-100">
              <span className="sr-only">{gate.pass ? "Passou: " : "Falhou: "}</span>
              {gate.name}
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-alabaster-300">
              {gate.reason || "Sem motivo registado."}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
