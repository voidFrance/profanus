"use client";

import { useEffect } from "react";

const HEX = "0123456789abcdef";

/**
 * Animação de clique na página inteira: um anel de brasa e seis caracteres
 * hexadecimais que saltam do ponto do clique, como pedaços de um hash.
 * Elementos efêmeros, removidos ao fim da animação; nada com menos movimento.
 */
export function ClickBurst() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.className = "click-layer";
    document.body.append(layer);

    const onDown = (event: PointerEvent) => {
      if (reduced.matches || event.button !== 0) return;
      const burst = document.createElement("div");
      burst.className = "click-burst";
      burst.style.left = `${event.clientX}px`;
      burst.style.top = `${event.clientY}px`;
      const ring = document.createElement("span");
      ring.className = "click-ring";
      burst.append(ring);
      for (let i = 0; i < 6; i++) {
        const bit = document.createElement("span");
        bit.className = "click-bit";
        const angle = (i / 6) * Math.PI * 2 + Math.random() * 0.6;
        const dist = 34 + Math.random() * 26;
        bit.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
        bit.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
        bit.textContent = HEX[Math.floor(Math.random() * 16)] ?? "0";
        burst.append(bit);
      }
      layer.append(burst);
      window.setTimeout(() => burst.remove(), 700);
    };

    window.addEventListener("pointerdown", onDown, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onDown);
      layer.remove();
    };
  }, []);

  return null;
}
