"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { CommandLineIcon, RefreshIcon, Search01Icon, Tick02Icon } from "@hugeicons/core-free-icons";
import "./call-chip.css";

/**
 * Pílula de execução (porte do CallChip do React Bits) no vermelho do sistema.
 * O preenchimento só anda com progresso real (`progress`, fases concluídas
 * / total); sem ele fica parado — nada de barra fingida. O relógio conta a
 * partir de `startedAt` do run, não da abertura da página.
 */

export type CallChipStatus = "idle" | "running" | "done" | "error";

const ICONS = { search: Search01Icon, terminal: CommandLineIcon } as const;
const WORDS: Record<CallChipStatus, string> = {
  idle: "agendada",
  running: "em curso",
  done: "concluída",
  error: "falhou",
};
const SHAKE = [0, -1, 1, -0.66, 0.66, -0.33, 0];

type Glyph = "tool" | "check" | "retry";
const glyphOf = (s: CallChipStatus): Glyph => (s === "done" ? "check" : s === "error" ? "retry" : "tool");

const toMs = (d: Date | string | number | null | undefined) =>
  d == null ? null : typeof d === "number" ? d : new Date(d).getTime();

function fmt(ms: number) {
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return m < 60 ? `${m}m ${String(s).padStart(2, "0")}s` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;
}

function fractionOf(status: CallChipStatus, progress: number | undefined) {
  if (status === "done") return 1;
  if (status === "idle") return 0;
  return Math.min(1, Math.max(0, progress ?? 0));
}

interface CallChipProps {
  status: CallChipStatus;
  name: string;
  argument?: string | undefined;
  icon?: keyof typeof ICONS | undefined;
  /** 0–1, progresso real. */
  progress?: number | undefined;
  startedAt?: Date | string | number | null;
  finishedAt?: Date | string | number | null;
  className?: string;
}

export function CallChip({
  status,
  name,
  argument,
  icon = "search",
  progress,
  startedAt,
  finishedAt,
  className = "",
}: CallChipProps) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const firstStatus = useRef(status);
  const [mounted, setMounted] = useState(false);
  const [announce, setAnnounce] = useState("");

  const roll = useRef<{ cur: Glyph; prev: Glyph | null }>({ cur: glyphOf(status), prev: null });
  if (glyphOf(status) !== roll.current.cur) roll.current = { cur: glyphOf(status), prev: roll.current.cur };
  const glyphState = (g: Glyph) => (g === roll.current.cur ? "in" : g === roll.current.prev ? "out" : undefined);

  useEffect(() => setMounted(true), []);

  const start = toMs(startedAt);
  const end = toMs(finishedAt);

  useEffect(() => {
    const write = () => {
      if (!timerRef.current) return;
      timerRef.current.textContent = start == null ? "—" : fmt(Math.max(0, (end ?? Date.now()) - start));
    };
    write();
    if (status !== "running" || end != null) return;
    const id = window.setInterval(write, 100);
    return () => window.clearInterval(id);
  }, [status, start, end]);

  useLayoutEffect(() => {
    if (status === firstStatus.current && !roll.current.prev) return;
    setAnnounce(`${name}${argument ? ` ${argument}` : ""}: ${WORDS[status]}`);
    if (status !== "error" || !rootRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const anim = rootRef.current.animate(
      SHAKE.map((k) => ({ transform: `translateX(${k * 5}px)`, easing: "cubic-bezier(0.77, 0, 0.175, 1)" })),
      { duration: 450, composite: "add" },
    );
    return () => anim.cancel();
  }, [status, name, argument]);

  return (
    <span
      ref={rootRef}
      role="status"
      aria-busy={status === "running" || undefined}
      data-status={status}
      data-mounted={mounted ? "" : undefined}
      className={`call-chip${className ? ` ${className}` : ""}`}
    >
      <span
        className="call-chip__fill"
        aria-hidden="true"
        style={{ "--cc-f": fractionOf(status, progress) } as CSSProperties}
      />
      <span className="call-chip__slot" aria-hidden="true">
        <span className="call-chip__glyph" data-state={glyphState("tool")}>
          <HugeiconsIcon icon={ICONS[icon]} size={14} strokeWidth={1.5} />
        </span>
        <span className="call-chip__glyph" data-state={glyphState("check")}>
          <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={1.5} />
        </span>
        <span className="call-chip__glyph" data-state={glyphState("retry")}>
          <HugeiconsIcon icon={RefreshIcon} size={14} strokeWidth={1.5} />
        </span>
      </span>
      <span className="call-chip__name" aria-hidden="true">
        {name}
      </span>
      {argument ? (
        <span className="call-chip__arg" aria-hidden="true" title={argument}>
          {argument}
        </span>
      ) : null}
      <span ref={timerRef} className="call-chip__timer" aria-hidden="true">
        —
      </span>
      <span className="sr-only">
        {announce || `${name}${argument ? ` ${argument}` : ""}: ${WORDS[status]}`}
      </span>
    </span>
  );
}
