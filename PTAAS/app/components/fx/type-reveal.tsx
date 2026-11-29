/**
 * Voz de terminal — typing e reveal linha a linha, 100% CSS (DESIGN.md v2 §4:
 * "typing: CSS steps(); mono = largura estável, zero reflow"). Zero JS em
 * runtime: duração e steps são calculados no render.
 *
 * - TypedCommand: linha que se digita via clip-path em steps() — paint finito
 *   em elemento pequeno (a exceção consciente do catálogo de efeitos; nunca
 *   animar width/layout).
 * - RevealLine: linha que entra com opacity + translateY(4px), ~40ms/linha de
 *   atraso em cascata (mesma família do fx-row-in).
 * - TypeRevealFx: injetor de estilo, 1x por ecrã (padrão ConsoleFx/TableFx).
 *
 * reduced-motion: animation none = estado final estático, texto visível.
 */
export function TypeRevealFx() {
  return (
    <style>{`
.pf-type {
  animation-name: pf-fx-type;
  animation-fill-mode: both;
}
@keyframes pf-fx-type {
  from { clip-path: inset(0 100% 0 0); }
  to { clip-path: inset(0 0 0 0); }
}
.pf-line {
  animation: pf-fx-line var(--motion-dur-3) var(--ease-out) both;
}
@keyframes pf-fx-line {
  from { opacity: 0; transform: translateY(4px); }
  to { opacity: 1; transform: none; }
}
@media (prefers-reduced-motion: reduce) {
  .pf-type, .pf-line { animation: none; }
}
    `}</style>
  );
}

/** Uma linha mono que se digita. `speed` = ms por caractere. */
export function TypedCommand({
  text,
  delay = 0,
  speed = 35,
  className = "",
}: {
  text: string;
  delay?: number;
  speed?: number;
  className?: string;
}) {
  const chars = Math.max(text.length, 1);
  return (
    <span
      className={`pf-type ${className}`}
      style={{
        animationDelay: `${delay}ms`,
        animationDuration: `${chars * speed}ms`,
        animationTimingFunction: `steps(${chars}, end)`,
      }}
    >
      {text}
    </span>
  );
}

/** Linha de saída que entra em cascata. `delay` absoluto em ms. */
export function RevealLine({
  delay = 0,
  className = "",
  children,
}: {
  delay?: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`pf-line ${className}`} style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}
