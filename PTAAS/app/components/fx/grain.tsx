/**
 * Camada de grão de filme (feTurbulence) fixa e inerte.
 * SVG data-URI resolvido uma vez em módulo (cache partilhado por instância).
 */
const GRAIN_URI =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function Grain() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-(--z-toast)"
      style={{ backgroundImage: GRAIN_URI, opacity: "0.04" }}
    />
  );
}
