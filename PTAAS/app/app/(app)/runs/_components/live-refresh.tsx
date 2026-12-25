"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

const INTERVAL_MS = 2000;

/**
 * Revalida os dados do servidor de forma assíncrona a cada 2 s enquanto o run está em curso.
 * Para quando o run fecha e quando a aba fica oculta.
 */
export function LiveRefresh({ running }: { running: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!running) return;

    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    };
    const start = () => {
      if (timer === null) timer = window.setInterval(() => router.refresh(), INTERVAL_MS);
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
  }, [running, router]);

  if (!running) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-state-running">
      <span
        aria-hidden="true"
        className="size-1.5 animate-pulse bg-state-running motion-reduce:animate-none"
      />
      ao vivo
    </span>
  );
}
