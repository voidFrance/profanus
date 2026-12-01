"use client";

import { useEffect, useId, useRef, useSyncExternalStore, type KeyboardEvent } from "react";

/**
 * Luz quente opcional: um filtro âmbar por cima de tudo, para uso à noite.
 * "auto" liga entre WARM_FROM e WARM_UNTIL (hora local); "on"/"off" forçam.
 * O estado vive em localStorage e é partilhado entre o aplicador e os seletores.
 */
export type WarmPref = "auto" | "on" | "off";

const STORAGE_KEY = "pf-warm-light";
const WARM_FROM = 18;
const WARM_UNTIL = 6;
const PREFS: readonly WarmPref[] = ["auto", "on", "off"];
const LABELS: Record<WarmPref, string> = { auto: "Auto", on: "Sim", off: "Não" };

const listeners = new Set<() => void>();
let current: WarmPref = "auto";
let loaded = false;

function load(): WarmPref {
  if (!loaded && typeof window !== "undefined") {
    loaded = true;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored === "auto" || stored === "on" || stored === "off") current = stored;
    } catch {
      // Armazenamento indisponível: fica em "auto".
    }
  }
  return current;
}

function setWarmPref(next: WarmPref) {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Sem persistência: vale só para esta página.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function useWarmPref(): WarmPref {
  return useSyncExternalStore(subscribe, load, () => "auto");
}

function isWarmHour(date: Date): boolean {
  const h = date.getHours();
  return h >= WARM_FROM || h < WARM_UNTIL;
}

/** Aplica `data-warm` no <html>; o CSS desenha o filtro. Montado uma vez no layout raiz. */
export function WarmLight() {
  const pref = useWarmPref();

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const on = pref === "on" || (pref === "auto" && isWarmHour(new Date()));
      if (on) root.dataset.warm = "on";
      else delete root.dataset.warm;
    };
    apply();
    if (pref !== "auto") return;
    const id = window.setInterval(apply, 60_000);
    return () => window.clearInterval(id);
  }, [pref]);

  return null;
}

/** Seletor Auto / Sim / Não da luz quente. */
export function WarmLightSwitch({ className = "" }: { className?: string }) {
  const pref = useWarmPref();
  const labelId = useId();
  const refs = useRef<Record<WarmPref, HTMLButtonElement | null>>({
    auto: null,
    on: null,
    off: null,
  });

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : PREFS.length - 1;
    const next = PREFS[(index + step) % PREFS.length] ?? "auto";
    setWarmPref(next);
    refs.current[next]?.focus();
  }

  return (
    <div className={`inline-flex items-center gap-2 ${className}`}>
      <span id={labelId} className="font-mono text-micro font-medium uppercase text-alabaster-400">
        Luz quente
      </span>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        title={`Auto: liga das ${WARM_FROM}h às ${WARM_UNTIL}h`}
        className="inline-flex h-8 items-center border border-void-700 bg-void-900 p-0.5"
      >
        {PREFS.map((value, index) => {
          const active = value === pref;
          return (
            <button
              key={value}
              ref={(el) => {
                refs.current[value] = el;
              }}
              type="button"
              role="radio"
              aria-checked={active}
              tabIndex={active ? 0 : -1}
              onClick={() => setWarmPref(value)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={[
                "h-7 px-2 font-mono text-micro font-medium uppercase transition-colors duration-(--motion-dur-2) ease-smooth focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ember",
                active
                  ? "bg-ember-wash text-text-primary"
                  : "text-text-meta hover-fine:text-text-primary",
              ].join(" ")}
            >
              {LABELS[value]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
