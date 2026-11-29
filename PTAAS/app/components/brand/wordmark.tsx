export interface WordmarkProps {
  className?: string | undefined;
  /** Largura em px (altura segue o viewBox). Padrão 168. */
  size?: number | undefined;
}

/**
 * Wordmark PROFANUS v2 — Geist 500, tracking .22em, alabaster.
 * SVG para que `width`/CSS continuem a escalar o conjunto (contrato antigo).
 * O símbolo "P" em ember vive no NavDock, não aqui.
 */
export function Wordmark({ className = "", size = 168 }: WordmarkProps) {
  return (
    <svg
      viewBox="0 0 140 28"
      width={size}
      height={Math.round((size * 28) / 140)}
      role="img"
      aria-label="PROFANUS"
      className={className}
    >
      <text
        x="0"
        y="21.5"
        fontFamily="var(--font-mona), ui-sans-serif, system-ui, sans-serif"
        fontSize="20"
        textLength="138"
        lengthAdjust="spacing"
        style={{ fontVariationSettings: '"wdth" 118, "wght" 560' }}
        fill="var(--color-alabaster-100)"
      >
        PROFANUS
      </text>
    </svg>
  );
}
