import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { Frame } from "@/components/hud/frame";
import { BrandLockup } from "@/components/auth/brand-lockup";
import {
  ResetConfirmForm,
  ResetLinkInvalid,
  ResetRequestForm,
} from "@/components/auth/reset-form";

export const metadata: Metadata = {
  title: "Redefinir senha",
  description: "Redefina a senha da sua conta no Profanus.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function RedefinirPage({ searchParams }: { searchParams: SearchParams }) {
  const raw = (await searchParams).token;
  const hasParam = raw !== undefined;
  const token = typeof raw === "string" ? raw.trim() : "";
  // ?token= presente mas vazio, repetido ou curto demais: link quebrado, não o pedido inicial.
  const malformed = hasParam && (token.length < 20 || token.length > 200);

  return (
    <AuthShell>
      <Frame className="w-full">
        <section aria-labelledby="redefinir-title" className="p-5 md:p-8">
          <BrandLockup />

          <h1
            id="redefinir-title"
            className="mt-6 font-display text-h2 uppercase text-alabaster-100"
          >
            Redefinir senha
          </h1>
          <p className="mt-2 text-body text-alabaster-300">
            {hasParam
              ? "Escolha uma nova senha. Ao salvar, as sessões abertas serão encerradas."
              : "Informe o email da conta. Se ele estiver cadastrado, enviamos um link."}
          </p>

          {!hasParam ? <ResetRequestForm /> : malformed ? <ResetLinkInvalid /> : <ResetConfirmForm token={token} />}

          <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
            Lembrou a senha?{" "}
            <Link
              href="/login"
              className="text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
            >
              Entrar
            </Link>
          </p>
        </section>
      </Frame>
    </AuthShell>
  );
}
