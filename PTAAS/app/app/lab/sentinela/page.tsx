import type { Metadata } from "next";
import { Sentinel } from "@/components/engraving/sentinel";

export const metadata: Metadata = {
  title: "Sentinela",
  robots: { index: false, follow: false },
};

/** Bancada da gravura animada: fora do sitemap e da navegação. */
export default function SentinelLabPage() {
  return (
    <main className="paper grid min-h-dvh items-center px-5 py-13 font-text lg:px-8">
      <div className="mx-auto grid w-full max-w-[1180px] items-center gap-8 lg:grid-cols-[1fr_1.1fr] lg:gap-13">
        <div>
          <p className="font-mono text-xs text-blood">Laboratório de gravura</p>
          <h1 className="mt-3 text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-paper-ink">
            A sentinela
          </h1>
          <p className="mt-5 max-w-md text-pretty text-paper-ink-2">
            Gravura a nanquim gerada por código: hachura de espessura variável em três direções,
            calculada para a resolução da sua tela. Os ataques se partem contra a palma.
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
