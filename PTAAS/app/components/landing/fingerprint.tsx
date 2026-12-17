import { useId } from "react";
import "./fingerprint.css";

// Cada família interpola duas curvas de Bézier desenhadas à mão.
function ridges(outer: number[], inner: number[], steps: number) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const points = outer.map((value, j) => {
      const waviness = 1.4 * Math.sin(j * 0.3 + i * 0.89);
      return Math.round(value + (inner[j]! - value) * i / steps + waviness);
    });
    const cuts = [
      99 + (i * 139 + 63) % 375, i % 3 ? 7 : 17,
      50 + (i * 131) % 225, i % 2 ? 9 : 22,
      130 + (i * 34) % 97, i % 4 ? 9 : 16, 250, 11,
    ];
    return (
      <path key={i} d={`M${points.slice(0, 2).join(" ")} C${points.slice(2).join(" ")}`}
        opacity={(0.885 + 0.115 * Math.sin(i * 5)).toFixed(2)} strokeDasharray={cuts.join(" ")} />
    );
  });
}

const print = (
  <g transform="rotate(19 240 240)" fill="none" stroke="white" strokeWidth="3.6" strokeLinecap="round">
    {ridges(
      [-16,470, 42,407,33,316,36,222, 39,90,106,0,234,0, 359,0,426,74,436,204, 440,261,453,287,505,306],
      [80,480, 156,410,147,326,158,236, 167,162,200,128,243,128, 291,128,333,166,331,232, 330,309,391,342,507,354],
      15,
    )}
    {ridges(
      [88,480, 164,410,155,326,166,236, 175,166,201,136,243,136, 286,136,325,171,323,232, 321,279,342,326,308,380, 285,415,250,446,258,486],
      [163,490, 234,403,205,326,233,239, 238,223,238,215,245,215, 254,215,258,227,252,252, 240,302,252,338,234,390, 224,420,201,448,192,491],
      9,
    )}
    {ridges(
      [264,490, 254,427,348,381,333,294, 359,347,412,356,491,365],
      [368,516, 368,472,421,408,439,408, 468,408,481,418,496,411],
      9,
    )}
    <path d="M244 225C231 285 234 310 221 365S191 426 174 471M336 303Q340 320 351 331M223 359Q230 343 230 324M237 267Q244 249 244 243" />
  </g>
);

export function Fingerprint() {
  const id = useId();
  return (
    <label className="pf-fingerprint" data-inview>
      <input type="checkbox" aria-label="Realçar contraste da impressão digital ilustrada" />
      <svg viewBox="0 0 480 480" aria-hidden="true">
        <defs>
          <mask id={id}>{print}</mask>
          <radialGradient id={`${id}-ink`} gradientUnits="userSpaceOnUse" cx="240" cy="240" r="233"
            gradientTransform="rotate(19 240 240) translate(40 0) scale(.83 1)">
            <stop stopColor="var(--print-core, var(--color-ember-text))" />
            <stop offset=".65" stopColor="var(--print-edge, var(--color-ember))" />
            <stop offset="1" stopColor="var(--print-edge, var(--color-ember))" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-light`} x2="0" y2="1">
            <stop stopColor="var(--color-ember-hot)" stopOpacity="0" />
            <stop offset=".8" stopColor="var(--color-alabaster-100)" />
            <stop offset="1" stopColor="var(--color-ember-hot)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g mask={`url(#${id})`}>
          <rect width="480" height="480" fill={`url(#${id}-ink)`} />
          <rect className="pf-fingerprint-beam" y="-100" width="480" height="100" fill={`url(#${id}-light)`} />
        </g>
        <path d="M1 17V1h16 M463 1h16v16 M479 463v16h-16 M17 479H1v-16" stroke="var(--color-line-ui)" fill="none" />
      </svg>
      <span className="pf-contrast" aria-hidden="true">Realçar contraste</span>
    </label>
  );
}
