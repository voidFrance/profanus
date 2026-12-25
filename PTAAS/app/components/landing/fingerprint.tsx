"use client";

import { useState } from "react";
import "./fingerprint.css";

/** Curvas determinísticas: a mesma impressão funciona sem imagens externas. */
function ridges(id: string, outer: number[], inner: number[], steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const points = outer.map((value, j) => {
      const waviness = 1.4 * Math.sin(j * 0.3 + i * 0.89);
      return Math.round(value + (inner[j]! - value) * (i / steps) + waviness);
    });
    const cuts = [
      99 + ((i * 139 + 63) % 375), i % 3 ? 7 : 17,
      50 + ((i * 131) % 225), i % 2 ? 9 : 22,
      130 + ((i * 34) % 97), i % 4 ? 9 : 16, 250, 11,
    ];
    return (
      <path
        key={`${id}-${i}`}
        d={`M${points.slice(0, 2).join(" ")} C${points.slice(2).join(" ")}`}
        opacity={(0.82 + 0.18 * Math.sin(i * 5)).toFixed(2)}
        strokeDasharray={cuts.join(" ")}
      />
    );
  });
}

function FingerprintMark() {
  return (
    <g transform="rotate(19 240 240)" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round">
      {ridges(
        "outer",
        [-16,470, 42,407,33,316,36,222, 39,90,106,0,234,0, 359,0,426,74,436,204, 440,261,453,287,505,306],
        [80,480, 156,410,147,326,158,236, 167,162,200,128,243,128, 291,128,333,166,331,232, 330,309,391,342,507,354],
        15,
      )}
      {ridges(
        "middle",
        [88,480, 164,410,155,326,166,236, 175,166,201,136,243,136, 286,136,325,171,323,232, 321,279,342,326,308,380, 285,415,250,446,258,486],
        [163,490, 234,403,205,326,233,239, 238,223,238,215,245,215, 254,215,258,227,252,252, 240,302,252,338,234,390, 224,420,201,448,192,491],
        9,
      )}
      {ridges(
        "inner",
        [264,490, 254,427,348,381,333,294, 359,347,412,356,491,365],
        [368,516, 368,472,421,408,439,408, 468,408,481,418,496,411],
        9,
      )}
      <path d="M244 225C231 285 234 310 221 365S191 426 174 471M336 303Q340 320 351 331M223 359Q230 343 230 324M237 267Q244 249 244 243" />
    </g>
  );
}

const LAYERS = [
  { name: "base", label: "Relatório" },
  { name: "core", label: "SHA-256" },
  { name: "top", label: "Evidência" },
] as const;

export function Fingerprint() {
  const [expanded, setExpanded] = useState(false);

  return (
    <button
      type="button"
      className="pf-fingerprint"
      data-expanded={expanded}
      onClick={() => setExpanded((value) => !value)}
      aria-pressed={expanded}
      aria-describedby="pf-print-description"
    >
      <span className="pf-print-stage" aria-hidden="true">
        {LAYERS.map(({ name, label }) => (
          <svg
            key={name}
            className={`pf-print-layer pf-print-${name}`}
            viewBox="0 0 480 480"
            role="presentation"
          >
            <FingerprintMark />
            <title>{label}</title>
          </svg>
        ))}
        <span className="pf-print-key pf-print-key-top">Evidência</span>
        <span className="pf-print-key pf-print-key-core">SHA-256</span>
        <span className="pf-print-key pf-print-key-base">Relatório</span>
      </span>
      <span className="pf-print-control">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="m2 8 10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5" />
        </svg>
        {expanded ? "Reunir camadas" : "Explorar camadas"}
      </span>
      <span className="sr-only" id="pf-print-description">
        A ilustração representa a evidência, o hash SHA-256 e o relatório. Ative para separar as camadas.
      </span>
    </button>
  );
}