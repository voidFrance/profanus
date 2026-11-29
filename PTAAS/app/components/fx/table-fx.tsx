/**
 * Efeitos de movimento para linhas de tabela (assets):
 * - .fx-row-in    — entrada em stagger (opacity + translateY), delay inline por linha;
 * - .fx-row-sweep — brilho que atravessa a linha no hover, por transform.
 * Tudo desligado em prefers-reduced-motion. Zero JS.
 */
export function TableFx() {
  return (
    <style>{`
.fx-row-in{animation:fx-row-in var(--motion-dur-3) var(--ease-out) both}
@keyframes fx-row-in{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
/* Stagger curto só nas 8 primeiras; as restantes ficam estáticas. */
tbody .fx-row-in:nth-child(2){animation-delay:40ms}
tbody .fx-row-in:nth-child(3){animation-delay:80ms}
tbody .fx-row-in:nth-child(4){animation-delay:120ms}
tbody .fx-row-in:nth-child(5){animation-delay:160ms}
tbody .fx-row-in:nth-child(6){animation-delay:200ms}
tbody .fx-row-in:nth-child(7){animation-delay:240ms}
tbody .fx-row-in:nth-child(8){animation-delay:280ms}
tbody .fx-row-in:nth-child(n+9){animation:none}
.fx-row-sweep{position:relative}
.fx-row-sweep::after{
  content:"";
  position:absolute;
  inset:0;
  pointer-events:none;
  transform:translateX(-100%);
  background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--color-ember) 7%,transparent),transparent);
}
@media (hover:hover) and (pointer:fine){
  .fx-row-sweep:hover::after{
    transform:translateX(0);
    transition:transform .4s cubic-bezier(.16,1,.3,1);
  }
}
@media (prefers-reduced-motion:reduce){
  .fx-row-in{animation:none}
  .fx-row-sweep::after{display:none}
}
    `}</style>
  );
}
