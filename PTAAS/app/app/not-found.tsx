import type { Metadata } from "next";
import Link from "next/link";
import { BrandLockup } from "@/components/auth/brand-lockup";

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
      <div className="flex max-w-lg flex-col items-start gap-5">
        <BrandLockup />
        <p className="mt-8 font-mono text-ember-text">404</p>
        <h1 className="text-[40px] font-semibold leading-[44px] tracking-[-0.03em]">
          Página não encontrada
        </h1>
        <p className="text-body text-alabaster-300">Confira o endereço ou volte para a página inicial.</p>
        <Link href="/" className="inline-flex min-h-12 items-center rounded-inset bg-ember px-5 font-medium text-on-ember hover:bg-ember-hot">
          Voltar ao início
        </Link>
      </div>
    </main>
  );
}
