"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const PENDING_INTERVAL_MS = 2500;
const RUNNING_INTERVAL_MS = 4000;

export interface LiveRefreshProps {
  running?: boolean;
  pending?: boolean;
  active?: boolean;
}

/**
 * Revalida os dados do servidor automaticamente enquanto o run está agendado (2.5s)
 * ou em curso (4s). Para quando o run fecha e quando a aba fica oculta.
 */
export function LiveRefresh({ running = false, pending = false, active }: LiveRefreshProps) {
  const router = useRouter();
  const isActive = active ?? (running || pending);
  const intervalMs = pending ? PENDING_INTERVAL_MS : RUNNING_INTERVAL_MS;

  useEffect(() => {
    if (!isActive) return;

    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (timer === null) timer = window.setInterval(() => router.refresh(), intervalMs);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        router.refresh();
        start();
      } else {
        stop();
      }
    };

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
  }, [isActive, intervalMs, router]);

  if (!isActive) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-state-running">
      <span
        aria-hidden="true"
        className="size-1.5 animate-pulse bg-state-running motion-reduce:animate-none"
      />
      {pending ? "aguardando motor" : "ao vivo"}
    </span>
  );
}
