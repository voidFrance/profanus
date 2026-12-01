import type { Metadata } from "next";
import Link from "next/link";
import { Frame } from "@/components/hud/frame";

export const metadata: Metadata = {
  title: "404",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <main
      id="conteudo"
      className="relative isolate flex min-h-dvh items-center justify-center bg-void-950 px-4 py-13 text-alabaster-100 md:px-6"
    >
      <Frame header="> ERRO 404" meta="NENHUM PEDIDO ENVIADO" className="w-full max-w-[560px]">
        <div className="flex flex-col gap-5 p-5 md:p-8">
          <h1 className="font-display text-display uppercase tabular-nums text-alabaster-100">
            404
          </h1>
          <p className="font-mono text-h3 text-alabaster-100">
            Este endereço não está na superfície.
          </p>
          <p className="max-w-[65ch] text-body text-alabaster-300">
            Nenhum pedido foi enviado daqui.
          </p>
          <Link
            href="/"
            className="inline-flex h-11 w-fit items-center border border-ember bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-[background-color,color] duration-140 ease-smooth hover:bg-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100"
          >
            Voltar ao início
          </Link>
        </div>
      </Frame>
    </main>
  );
}
