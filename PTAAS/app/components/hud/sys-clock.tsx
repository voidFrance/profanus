"use client";

import { useEffect, useState } from "react";

function format(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}

/** Relógio UTC HH:MM:SS. SSR e primeira pintura: "--:--:--". Pausa com a aba oculta. */
export function SysClock({ className = "" }: { className?: string }) {
  const [text, setText] = useState("--:--:--");

  useEffect(() => {
    let id: number | undefined;
    const tick = () => setText(format(new Date()));
    const start = () => {
      if (id !== undefined) return;
      tick();
      id = window.setInterval(tick, 1000);
    };
    const stop = () => {
      if (id === undefined) return;
      window.clearInterval(id);
      id = undefined;
    };
    const onVisibility = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return (
    <time suppressHydrationWarning className={`tabular-nums ${className}`}>
      {text}
    </time>
  );
}
