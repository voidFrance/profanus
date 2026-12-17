"use client";

import { useState } from "react";
import { AsciiStage } from "@/components/ascii/ascii-stage";
import type { SceneName } from "@/components/ascii/scenes";

const SCENES: ReadonlyArray<{ name: SceneName; title: string; note: string }> = [
  { name: "orb", title: "Orbe", note: "Esfera com bandas correndo e anel equatorial em brasa." },
  { name: "torus", title: "Órbita", note: "Dois anéis cruzados: o radar em rotação." },
  { name: "shield", title: "Selo", note: "Escudo extrudido com ✓ em relevo: posse comprovada." },
];

function Meter({ ms, cols, rows }: { ms: number; cols: number; rows: number }) {
  return (
    <span className="font-mono text-micro tabular-nums text-alabaster-400">
      {cols}×{rows} células · {ms.toFixed(2)} ms/quadro
    </span>
  );
}

export function AsciiLab() {
  const [hero, setHero] = useState({ ms: 0, cols: 0, rows: 0 });
  const [small, setSmall] = useState<Record<string, { ms: number; cols: number; rows: number }>>({});

  return (
    <main className="min-h-dvh bg-void-950 px-5 py-13 font-text text-alabaster-100 lg:px-8">
      <div className="mx-auto max-w-[1180px]">
        <p className="font-mono text-xs text-ember-text">Laboratório</p>
        <h1 className="mt-3 text-[40px] font-semibold leading-[44px] tracking-[-0.03em]">
          ASCII vetorial
        </h1>
        <p className="mt-5 max-w-2xl text-pretty text-alabaster-300">
          Cada forma é uma função de distância em 3D, iluminada e convertida em caracteres em
          tempo real. A grade acompanha o tamanho do contêiner; se o aparelho não aguenta, as
          células crescem sozinhas. Mova o ponteiro: a luz e a rotação seguem-no.
        </p>

        <section className="mt-8 overflow-hidden border border-void-700 bg-void-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-void-700 px-5 py-3">
            <span className="font-mono text-xs text-alabaster-300">
              morph · orbe → órbita → selo
            </span>
            <Meter {...hero} />
          </div>
          <AsciiStage
            scene="morph"
            label="Forma ASCII em brasa que se transforma de esfera em anéis e depois num escudo com um visto."
            className="h-[min(72vh,620px)] w-full"
            onFrame={(ms, cols, rows) => {
              if (Math.random() < 0.1) setHero({ ms, cols, rows });
            }}
          />
        </section>

        <div className="mt-5 grid gap-5 md:grid-cols-3">
          {SCENES.map((s) => (
            <section key={s.name} className="overflow-hidden border border-void-700 bg-void-900">
              <AsciiStage
                scene={s.name}
                label={`${s.title}: ${s.note}`}
                cell={10}
                className="aspect-square w-full"
                onFrame={(ms, cols, rows) => {
                  if (Math.random() < 0.08) setSmall((p) => ({ ...p, [s.name]: { ms, cols, rows } }));
                }}
              />
              <div className="border-t border-void-700 px-4 py-3">
                <h2 className="text-sm font-medium">{s.title}</h2>
                <p className="mt-1 text-xs leading-relaxed text-alabaster-400">{s.note}</p>
                <div className="mt-2">
                  <Meter {...(small[s.name] ?? { ms: 0, cols: 0, rows: 0 })} />
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
