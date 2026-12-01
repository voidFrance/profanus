"use client";

import { useEffect, useRef, useState } from "react";
import { useInView } from "motion/react";
import { SysClock } from "./sys-clock";

type Health = "loading" | "ok" | "down";

/** Faixa de estado: GET /api/healthz uma vez, ao entrar em vista. Sem polling. */
export function StatusStrip() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const [health, setHealth] = useState<Health>("loading");

  useEffect(() => {
    if (!inView) return;
    const ctl = new AbortController();
    fetch("/api/healthz", { cache: "no-store", signal: ctl.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((body: { status?: string }) => setHealth(body.status === "ok" ? "ok" : "down"))
      .catch(() => {
        if (!ctl.signal.aborted) setHealth("down");
      });
    return () => ctl.abort();
  }, [inView]);

  const label = health === "ok" ? "SIS · OK" : health === "down" ? "SIS · DEGRADADO" : "SIS · …";
  const mark = health === "ok" ? "bg-ok" : health === "down" ? "bg-crit" : "bg-text-meta";

  return (
    <div
      ref={ref}
      className="flex min-h-9 w-full items-center justify-between gap-3 border border-ember/40 bg-void-900 px-3 text-micro font-medium uppercase tabular-nums"
    >
      <span role="status" className="flex min-w-0 items-center gap-2 text-text-primary">
        <span aria-hidden="true" className={`size-1.5 shrink-0 ${mark}`} />
        <span className="truncate">{label}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2 text-text-meta">
        <span>SIS_HORA</span>
        <SysClock className="text-text-primary" />
        <span>UTC</span>
      </span>
    </div>
  );
}
