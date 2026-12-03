"use client";

import TechText from "@/components/fx/tech-text/TechText";

/** A manchete diz o serviço; a segunda linha carrega a cor. */
const LINES = [
  { text: "ATACAMOS SEU SITE", tone: "text-alabaster-100" },
  { text: "ANTES DOS HACKERS", tone: "text-ember" },
] as const;

/**
 * Manchete do herói em canvas (TechText). O h1 guarda o texto real para leitor
 * de tela e SEO; o desenho é decorativo. A cor vem do `color` do container
 * (currentColor), então segue os tokens nos dois temas.
 */
export function HeroHeadline() {
  return (
    <h1 id="hero-title" className="flex flex-col">
      <span className="sr-only">{LINES.map((line) => line.text).join(" ")}</span>
      {LINES.map((line) => (
        <span
          key={line.text}
          aria-hidden="true"
          className={`block h-14 font-display md:h-20 lg:h-24 ${line.tone}`}
        >
          <TechText
            text={line.text}
            align="left"
            fontWeight={700}
            fontSize={96}
            letterSpacing={-0.02}
            reveal="letter"
            intro="type"
            introDuration={1.4}
            labels={false}
            specks={8}
          />
        </span>
      ))}
    </h1>
  );
}
