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
  const base = `status-glyph size-3.5 shrink-0 ${color} ${className}`;
  if (kind === "queued") {
    return (
      <svg aria-hidden="true" viewBox="0 0 14 14" className={base}>
        <rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.2 2.1" />
      </svg>
    );
  }
  if (kind === "running" || kind === "stalled" || kind === "pending") {
    return (
      <svg aria-hidden="true" viewBox="0 0 14 14" className={base}>
        <rect x="1.5" y="1.5" width="11" height="11" fill="none" stroke="currentColor" strokeOpacity=".28" strokeWidth="1.4" />
        {kind === "running" || kind === "stalled" ? (
          <path
            className={kind === "running" ? "status-trace" : "status-trace-slow"}
            pathLength={100}
            d="M7 1.5h5.5v11h-11v-11z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinejoin="miter"
          />
        ) : (
          // pendente: meio círculo cheio (à espera de uma ação)
          <path d="M7 3.5h3.5v7H7z" fill="currentColor" />
        )}
      </svg>
    );
  }
  if (kind === "error") {
    return (
      <svg aria-hidden="true" viewBox="0 0 14 14" className={base}>
        <rect className="status-stamp" x="0.8" y="0.8" width="12.4" height="12.4" fill="currentColor" />
        <path className="status-draw" pathLength={1} d="M4.9 4.9l4.2 4.2M9.1 4.9l-4.2 4.2" fill="none" stroke="var(--color-surface-base)" strokeWidth="1.5" strokeLinecap="square" />
      </svg>
    );
  }
  // done / verified
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className={base}>
      <rect x="0.8" y="0.8" width="12.4" height="12.4" fill="currentColor" />
      <path className="status-draw" pathLength={1} d="M4.3 7.2l1.9 1.9 3.6-3.9" fill="none" stroke="var(--color-surface-base)" strokeWidth="1.6" strokeLinecap="square" strokeLinejoin="miter" />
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
