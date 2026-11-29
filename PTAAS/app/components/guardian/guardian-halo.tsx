import "./guardian.css";

/**
 * Halo de varredura atrás do Guardião: anel com escala (72 marcas, maiores a
 * cada 30°), anel tracejado e um arco vermelho que marca o alvo. Desenha-se
 * uma vez ao carregar e depois roda muito devagar; pára em reduced-motion e
 * quando o contentor marca `data-paused="true"`. Puramente decorativo.
 */

const TICKS = Array.from({ length: 72 }, (_, i) => {
  const a = (i * 5 * Math.PI) / 180;
  const long = i % 6 === 0;
  const r1 = 136;
  const r2 = long ? 147 : 141;
  const x1 = 200 + r1 * Math.cos(a);
  const y1 = 200 + r1 * Math.sin(a);
  const x2 = 200 + r2 * Math.cos(a);
  const y2 = 200 + r2 * Math.sin(a);
  return { d: `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`, long };
});

export function GuardianHalo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 400 400" aria-hidden="true" focusable="false" className={`gd-halo-svg ${className}`}>
      <g className="gd-halo">
        <circle cx="200" cy="200" r="136" className="gd-ring" pathLength={1} />
        <circle cx="200" cy="200" r="168" className="gd-ring-dash" />
        <circle cx="200" cy="200" r="104" className="gd-ring-inner" />
        {TICKS.map((t) => (
          <path key={t.d} d={t.d} className={t.long ? "gd-tick gd-tick-long" : "gd-tick"} />
        ))}
        {/* arco de -20° a 10° em r = 152 */}
        <path d="M342.8 148 A152 152 0 0 1 349.7 226.4" className="gd-arc" pathLength={1} />
      </g>
    </svg>
  );
}
