import type { ReactNode } from "react";

interface GlowFrameProps {
  children: ReactNode;
  className?: string;
  /** classe extra para o painel interior (ex.: bg transparente) */
  innerClassName?: string;
}

/**
 * Moldura com glow parado (token `glow-ember`, box-shadow estático, nunca animado)
 * + shine que percorre a borda no hover (camada cônica rotacionada: transform only,
 * pausada fora do hover, desligada em reduced-motion).
 * Reinterpretação própria do Border Beam (magicui, MIT) com tokens ember.
 */
export function GlowFrame({ children, className = "", innerClassName = "" }: GlowFrameProps) {
  return (
    <div className={`fx-glow-frame glow-ember relative overflow-hidden rounded-sm p-px ${className}`}>
      <span aria-hidden="true" className="fx-glow-shine" />
      <div className={`relative rounded-sm bg-ink-2 ${innerClassName}`}>{children}</div>
      <style>{`
.fx-glow-shine{
  position:absolute;
  inset:-100%;
  pointer-events:none;
  background:conic-gradient(
    transparent 0deg,
    transparent 300deg,
    color-mix(in srgb, var(--color-ember-hot) 70%, transparent) 332deg,
    transparent 360deg
  );
  animation:fx-glow-spin 4s linear infinite;
  animation-play-state:paused;
}
@keyframes fx-glow-spin{to{transform:rotate(1turn)}}
@media (hover:hover) and (pointer:fine){
  .fx-glow-frame:hover .fx-glow-shine{animation-play-state:running}
}
@media (prefers-reduced-motion:reduce){
  .fx-glow-shine{animation:none;opacity:0}
}
      `}</style>
    </div>
  );
}
