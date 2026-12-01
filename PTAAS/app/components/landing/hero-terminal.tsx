import { RevealLine, TypedCommand, TypeRevealFx } from "@/components/fx/type-reveal";

/**
 * Voz de terminal no herói (DESIGN.md v2 §5.2): comando digitado, resultado,
 * fecho com exit code e cursor — a forma canónica do EmptyState (§3).
 * Zero JS. Substitui a linha meta estática do herói e preserva a sua prova
 * ("posse confirmada · prova com sha-256 · somente leitura").
 *
 * Nota de token: semânticos text-primary/secondary/meta e `ember-text`
 * ainda não existem (fase 1 da migração, Quark) — primitivos alabaster/ember
 * usados provisoriamente; `$`/`»` são glifos decorativos aria-hidden
 * (carmesim pequeno como TEXTO legível fica para `ember-text`).
 */
export function HeroTerminal() {
  return (
    <div className="max-w-[34rem] font-mono text-micro leading-[1.8] normal-case tracking-normal">
      <TypeRevealFx />
      <p className="text-alabaster-100">
        <span aria-hidden="true" className="mr-2 text-ember-text">
          $
        </span>
        <TypedCommand text="profanus scan --alvo checkout.loja.com.br" delay={900} />
      </p>
      <RevealLine delay={2600} className="text-alabaster-300">
        <span aria-hidden="true" className="mr-2 text-ember-text">
          »
        </span>
        posse confirmada · prova com sha-256 · somente leitura
      </RevealLine>
      <RevealLine delay={3000} className="text-alabaster-400">
        done in 4.2s · <span className="text-ok">exit 0</span>
      </RevealLine>
    </div>
  );
}
