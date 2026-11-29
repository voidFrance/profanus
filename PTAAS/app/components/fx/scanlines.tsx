/**
 * Scanlines CRT fixas (definição canónica da direcção de arte: 1px a cada 3px, 3.5%).
 * Estáticas: não há nada a desligar em reduced-motion.
 */
export function Scanlines() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-(--z-toast)"
      style={{
        background:
          "repeating-linear-gradient(180deg, rgba(255,255,255,.035) 0 1px, transparent 1px 3px)",
      }}
    />
  );
}
