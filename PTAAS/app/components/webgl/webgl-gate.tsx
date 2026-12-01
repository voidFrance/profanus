"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

/** Lê um token de cor do :root (ex.: "--color-ember"). */
export function readToken(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return Boolean(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

export interface SceneHandle {
  /** A cena desenhou o primeiro frame: o fallback pode sair. */
  onReady: () => void;
  /** O contexto WebGL perdeu-se: volta ao fallback. */
  onLost: () => void;
}

/**
 * Monta uma cena WebGL por cima do seu fallback só quando há WebGL e o bloco
 * está perto do ecrã. O fallback fica no fluxo (define o tamanho) até a cena
 * reportar o primeiro frame; depois sai por opacidade, 240ms ease-smooth.
 */
export function WebGLGate({
  fallback,
  placeholder,
  scene,
  className = "",
}: {
  fallback: ReactNode;
  /** O que se vê enquanto a cena carrega, se o fallback só fizer sentido sem WebGL. */
  placeholder?: ReactNode;
  scene: (handle: SceneHandle) => ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [status, setStatus] = useState<"probe" | "ok" | "off">("probe");
  const [near, setNear] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setStatus(hasWebGL() ? "ok" : "off");
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || status !== "ok") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "100% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [status]);

  const live = status === "ok" && near;

  return (
    <div ref={ref} className={`relative ${className}`}>
      <div
        className="transition-opacity duration-(--motion-dur-3) ease-smooth"
        style={{ opacity: live && ready ? 0 : 1 }}
        aria-hidden={live && ready ? true : undefined}
      >
        {placeholder !== undefined && status !== "off" ? placeholder : fallback}
      </div>
      {live ? (
        <div aria-hidden="true" className="absolute inset-0">
          {scene({
            onReady: () => setReady(true),
            onLost: () => {
              setReady(false);
              setStatus("off");
            },
          })}
        </div>
      ) : null}
    </div>
  );
}
