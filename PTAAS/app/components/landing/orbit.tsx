import "./orbit.css";

// Each section of the ribbon is a projected ellipse. Only the group moves.
const rings = Array.from({ length: 156 }, (_, i) => {
  const a = (i * Math.PI * 2) / 156;
  const x = 320 + 170 * Math.cos(a);
  const y = 320 + 122 * Math.sin(a);
  const turn = (360 * i) / 156 + 42 * Math.sin(2 * a + 1);
  const radius = 98 + 27 * Math.sin(a * 3);
  return (
    <ellipse key={i} rx={radius.toFixed(1)} ry="54"
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`}
      opacity={(0.64 + 0.32 * Math.cos(a - 1)).toFixed(2)} />
  );
});

export function Orbit() {
  return (
    <svg className="pf-orbit" viewBox="0 0 640 640" fill="none" aria-hidden="true">
      <g stroke="currentColor" strokeWidth=".8">
        <circle cx="320" cy="320" r="298" opacity=".26" strokeDasharray="1 6"/>
        <circle cx="320" cy="320" r="248" opacity=".15"/>
        <g transform="rotate(-32 320 320)">
          <g className="pf-ribbon">{rings}</g>
          <ellipse cx="320" cy="320" rx="342" ry="120" opacity=".42"/>
          <g fill="currentColor">
            <circle cx="662" cy="320" r="4"/><circle cx="18" cy="264" r="3"/>
          </g>
        </g>
        <path d="M310 320h20m-10-10v20M16 320h12m584 0h12M320 16v12m0 584v12"/>
      </g>
    </svg>
  );
}
