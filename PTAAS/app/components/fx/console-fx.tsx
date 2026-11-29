/**
 * Movimento do console — só o que orienta.
 * `.row-sweep` atravessa a linha uma vez no hover/foco, por transform num
 * overlay `::after` (sem repintar a linha), desligado em reduced-motion.
 * O resto do console fica parado.
 */
export function ConsoleFx() {
  return (
    <style>{`
.row-sweep {
  position: relative;
}
.row-sweep::after {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  transform: translateX(-100%);
  background-image: linear-gradient(
    90deg,
    color-mix(in srgb, var(--color-ember) 7%, transparent) 0%,
    transparent 58%
  );
  background-repeat: no-repeat;
  transition: transform var(--motion-dur-3) var(--ease-out);
}
@media (hover: hover) and (pointer: fine) {
  .row-sweep:hover::after {
    transform: translateX(0);
  }
}
.row-sweep:focus-within::after {
  transform: translateX(0);
}
@media (prefers-reduced-motion: reduce) {
  .row-sweep::after {
    display: none;
  }
}
    `}</style>
  );
}
