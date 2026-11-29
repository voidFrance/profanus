/**
 * Cursor de terminal: bloco monoespaçado a piscar em passos secos —
 * keyframes com patamares planos (opacidade 1 ou 0), sem interpolar alpha.
 * Zero JS. Um cursor por contexto visível (anti-slop do DESIGN.md).
 * prefers-reduced-motion: aceso e parado (estado final).
 *
 * Estilo canónico: @utility cursor-blink + @keyframes pf-blink em
 * app/globals.css (merge do terminal tokens, 29/11/2026) — este componente
 * não injeta CSS; existe só para o markup e o aria-hidden.
 */
export function TerminalCursor({ className = "" }: { className?: string }) {
  return <span aria-hidden="true" className={`cursor-blink ${className}`} />;
}
