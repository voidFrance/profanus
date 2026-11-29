import type { ReactNode } from "react";

interface MarqueeProps {
  children: ReactNode;
  /** duração de um ciclo completo, em segundos */
  duration?: number;
  className?: string;
}

/**
 * Faixa infinita: duas cópias do conteúdo, loop por transform.
 * Pausa no hover (só ponteiro fino) e desliga em prefers-reduced-motion.
 */
export function Marquee({ children, duration = 26, className = "" }: MarqueeProps) {
  return (
    <div className={`fx-marquee overflow-hidden ${className}`}>
      <div className="fx-marquee__track" style={{ animationDuration: `${duration}s` }}>
        <div className="flex shrink-0 items-center">{children}</div>
        <div className="flex shrink-0 items-center" aria-hidden="true">
          {children}
        </div>
      </div>
      <style>{`
.fx-marquee__track{display:flex;width:max-content;animation:fx-marquee linear infinite}
@keyframes fx-marquee{to{transform:translateX(-50%)}}
@media (hover:hover) and (pointer:fine){
  .fx-marquee:hover .fx-marquee__track{animation-play-state:paused}
}
@media (prefers-reduced-motion:reduce){
  .fx-marquee__track{animation:none}
}
      `}</style>
    </div>
  );
}
