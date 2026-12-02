import type { Transition } from "motion/react";
import { AnimatedSpan, Terminal, TypingAnimation } from "@/components/vendor/terminal";
import { GlassSurface } from "@/components/vendor/glass-surface";
import { DUR, EASE_SMOOTH } from "@/lib/motion";

/** Pausa entre linhas do scan, em segundos (sequência do Terminal). */
const BEAT = 0.3;

const LINE_IN: Transition = { duration: DUR.reveal, ease: EASE_SMOOTH, delay: BEAT };

const FINDINGS = [
  { label: "CRÍTICO", tone: "text-sev-critical", mark: "bg-sev-critical", text: "SQL injection em /api/login" },
  { label: "ALTO", tone: "text-sev-high", mark: "bg-sev-high", text: "IDOR em /api/pedidos/:id" },
  { label: "MÉDIO", tone: "text-sev-medium", mark: "bg-sev-medium", text: "CORS permissivo em /api/perfil" },
] as const;

/**
 * Varredura de demonstração da Profanus, em terminal. Zero dados reais:
 * o domínio é um exemplo. Digitação, linhas e achados entram em sequência
 * (vendor/terminal); com prefers-reduced-motion o texto aparece pronto.
 */
export function HeroTerminal() {
  return (
    <GlassSurface className="font-extrabold">
      <Terminal>
        <TypingAnimation duration={28} className="text-alabaster-100">
          $ profanus run --alvo app.cliente.com.br
        </TypingAnimation>

        <AnimatedSpan transition={LINE_IN}>
          <span>
            <span className="text-ok">[ok]</span> posse comprovada · registro DNS TXT
          </span>
        </AnimatedSpan>

        <AnimatedSpan transition={LINE_IN}>
          <span>
            <span className="text-ok">[ok]</span> recon · 14 subdomínios · 3 portas abertas
          </span>
        </AnimatedSpan>

        <AnimatedSpan transition={LINE_IN}>
          <span className="text-alabaster-400">
            [..] varredura · /api/login · /api/pedidos/:id · /api/perfil
          </span>
        </AnimatedSpan>

        {FINDINGS.map((finding) => (
          <AnimatedSpan key={finding.label} transition={LINE_IN}>
            <span className="flex min-w-0 items-baseline gap-3">
              <span className={`inline-flex w-24 shrink-0 items-center gap-2 ${finding.tone}`}>
                <span aria-hidden="true" className={`size-2 shrink-0 rounded-dot ${finding.mark}`} />
                {finding.label}
              </span>
              <span className="min-w-0 text-alabaster-100">{finding.text}</span>
            </span>
          </AnimatedSpan>
        ))}

        <AnimatedSpan transition={LINE_IN}>
          <span className="block border-t border-alabaster-100/10 pt-3 text-alabaster-300">
            <span className="text-ok">[ok]</span> run concluído · 3 achados · relatório selado sha-256
          </span>
        </AnimatedSpan>
      </Terminal>
    </GlassSurface>
  );
}
