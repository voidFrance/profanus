import type { Metadata } from "next";
import { Sentinel } from "@/components/engraving/sentinel";

export const metadata: Metadata = {
  title: "Sentinela",
  robots: { index: false, follow: false },
};

/** Bancada da gravura animada: fora do sitemap e da navegação. */
export default function SentinelLabPage() {
  return (
    <main className="paper min-h-dvh px-5 py-12 sm:px-6">
      <div className="mx-auto grid max-w-[1180px] items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-blood">laboratório · gravura</p>
          <h1 className="type-display mt-3 text-h2 font-semibold text-paper-ink">
            A sentinela.{" "}
            <span className="type-whisper text-blood">Nenhum pedido passa sem posse.</span>
          </h1>
          <p className="mt-5 max-w-md text-pretty text-paper-ink-2">
            Gravura a nanquim gerada por código: hachura de espessura variável em três direções,
            calculada para a resolução do seu ecrã. Os ataques partem-se contra a palma.
            Clique ou toque na gravura para lançar um.
          </p>
        </div>
        <div className="mx-auto w-full max-w-[620px]">
          <Sentinel className="aspect-[3/4] w-full" />
        </div>
      </div>
    </main>
  );
}
