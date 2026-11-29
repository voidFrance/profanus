/**
 * Entradas das páginas de detalhe do console (run, achado, alvo).
 * Só `opacity` + `transform`; zero JS e uma entrada por container.
 *
 * .fx-enter   — painel isolado que troca de estado (ex.: posse confirmada).
 * .fx-stagger — grupo: filhos entram em stagger curto 45–55ms, teto 220ms.
 * .fx-open    — conteúdo de <details> quando abre (nunca anima height).
 * Tudo desligado em prefers-reduced-motion (estado final estático).
 */
export function DetailFx() {
  return (
    <style>{`
@keyframes fx-enter {
  from { opacity: 0; transform: translateY(8px); }
  to   { opacity: 1; transform: none; }
}
.fx-enter { animation: fx-enter var(--motion-dur-3) var(--ease-out) both; }

.fx-stagger > * { animation: fx-enter var(--motion-dur-3) var(--ease-out) both; }
.fx-stagger > :nth-child(2) { animation-delay: 45ms; }
.fx-stagger > :nth-child(3) { animation-delay: 90ms; }
.fx-stagger > :nth-child(4) { animation-delay: 140ms; }
.fx-stagger > :nth-child(5) { animation-delay: 185ms; }
.fx-stagger > :nth-child(n+6) { animation-delay: 220ms; }

@keyframes fx-open {
  from { opacity: 0; transform: translateY(-4px); }
  to   { opacity: 1; transform: none; }
}
details[open] > .fx-open {
  animation: fx-open var(--motion-dur-3) var(--ease-out) both;
}

@media (prefers-reduced-motion: reduce) {
  .fx-enter,
  .fx-stagger > *,
  details[open] > .fx-open { animation: none; }
}
    `}</style>
  );
}
