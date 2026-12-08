/**
 * Glifos vetoriais de estado e severidade.
 *
 * Estado (como os ícones de estado do Linear): anel tracejado = na fila,
 * traço que percorre o contorno = em curso, o mesmo traço lento e esmaecido = sem resposta,
 * quadrado com ✓ que se desenha = concluído,
 * círculo com ✗ = erro. Severidade (como o ícone de prioridade do Linear):
 * quatro barras de sinal, acesas conforme o nível.
 *
 * Só o glifo leva cor; o texto fica neutro e em caixa normal. SVG puro com
 * CSS (stroke-dashoffset / rotate), sem JS, respeita prefers-reduced-motion.
 * Severidade imprime as barras da esquerda para a direita; crítica pisca
 * duas vezes depois de impressa; o quadrado de erro carimba antes do ✗.
 */

import type { CSSProperties, ReactNode } from "react";

export type StatusKind = "queued" | "running" | "stalled" | "done" | "error" | "verified" | "pending";
export type SeverityKind = "crit" | "high" | "med" | "low" | "info";

const STATUS_COLOR: Record<StatusKind, string> = {
  queued: "text-text-meta",
  pending: "text-state-running",
  running: "text-state-running",
  stalled: "text-state-running",
  done: "text-state-verified",
  verified: "text-state-verified",
  error: "text-state-error",
};

export function StatusGlyph({ kind, className = "" }: { kind: StatusKind; className?: string }) {
  const color = STATUS_COLOR[kind];
  const base = `status-glyph size-4 shrink-0 ${color} ${className}`;
  if (kind === "queued") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className={base}>
        <circle
          cx="8"
          cy="8"
          r="6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeOpacity="0.55"
          strokeDasharray="2.3 2.3"
        />
        <circle cx="8" cy="8" r="1.4" fill="currentColor" fillOpacity="0.45" />
      </svg>
    );
  }
  if (kind === "running" || kind === "stalled" || kind === "pending") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className={base}>
        <circle
          cx="8"
          cy="8"
          r="6"
          fill="currentColor"
          fillOpacity="0.08"
          stroke="currentColor"
          strokeOpacity="0.25"
          strokeWidth="1.25"
        />
        {kind === "running" || kind === "stalled" ? (
          <>
            <circle
              className={kind === "running" ? "status-trace" : "status-trace-slow"}
              cx="8"
              cy="8"
              r="6"
              pathLength={100}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
            <circle cx="8" cy="8" r="2" fill="currentColor" />
          </>
        ) : (
          <path d="M8 4a4 4 0 0 1 0 8z" fill="currentColor" fillOpacity="0.8" />
        )}
      </svg>
    );
  }
  if (kind === "error") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className={base}>
        <circle
          className="status-stamp"
          cx="8"
          cy="8"
          r="6.25"
          fill="currentColor"
          fillOpacity="0.14"
          stroke="currentColor"
          strokeOpacity="0.75"
          strokeWidth="1.25"
        />
        <path
          className="status-draw"
          pathLength={1}
          d="M5.75 5.75 10.25 10.25M10.25 5.75 5.75 10.25"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.55"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  // done / verified
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={base}>
      <circle
        cx="8"
        cy="8"
        r="6.25"
        fill="currentColor"
        fillOpacity="0.14"
        stroke="currentColor"
        strokeOpacity="0.72"
        strokeWidth="1.25"
      />
      <path
        className="status-draw"
        pathLength={1}
        d="M5.25 8.2 7.1 10.05 10.85 6.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Glifo + rótulo, sem caixa à volta. */
export function StatusMark({
  kind,
  children,
  className = "",
  labelClassName = "",
}: {
  kind: StatusKind;
  children: ReactNode;
  className?: string;
  labelClassName?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-body text-text-secondary ${className}`}>
      <StatusGlyph kind={kind} />
      <span className={labelClassName}>{children}</span>
    </span>
  );
}

const SEV_LEVEL: Record<SeverityKind, number> = { crit: 4, high: 3, med: 2, low: 1, info: 0 };
const SEV_COLOR: Record<SeverityKind, string> = {
  crit: "text-sev-critical",
  high: "text-sev-high",
  med: "text-sev-medium",
  low: "text-sev-low",
  info: "text-sev-info",
};

/** Barras de sinal: 4 = crítica, 1 = baixa, 0 = informativo (só contorno). */
export function SeverityGlyph({ kind, className = "" }: { kind: SeverityKind; className?: string }) {
  const level = SEV_LEVEL[kind];
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 14 14"
      className={`sev-glyph size-3.5 shrink-0 ${SEV_COLOR[kind]} ${kind === "crit" ? "sev-alert" : ""} ${className}`}
    >
      {[0, 1, 2, 3].map((i) => {
        const h = 3.5 + i * 2.6;
        const on = i < level;
        return (
          <rect
            key={i}
            className="sev-bar"
            style={{ "--i": i } as CSSProperties}
            x={0.6 + i * 3.4}
            y={12.5 - h}
            width="2.6"
            height={h}
            rx="0"
            fill={on ? "currentColor" : "none"}
            stroke="currentColor"
            strokeOpacity={on ? 1 : 0.5}
            strokeWidth={on ? 0 : 1}
          />
        );
      })}
    </svg>
  );
}

export function SeverityMark({
  kind,
  children,
  className = "",
}: {
  kind: SeverityKind;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-body text-text-primary ${className}`}>
      <SeverityGlyph kind={kind} />
      <span>{children}</span>
    </span>
  );
}
