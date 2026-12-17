import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { currentTerms } from "@/lib/consent";

export const metadata: Metadata = {
  title: "Criar organização",
  description: "Crie a organização e a primeira conta no Profanus.",
  robots: { index: false, follow: false },
};

// A versão a aceitar vem do banco a cada pedido: publicar Termos novos não exige build.
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const [terms, privacy] = await Promise.all([currentTerms("terms"), currentTerms("privacy")]);
  return (
    <AuthShell>
      <section aria-labelledby="register-title">
        <h1
          id="register-title"
          className="text-balance text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-alabaster-100"
        >
          Criar organização
        </h1>
        <p className="mt-3 text-base leading-6 text-alabaster-300">
          Uma conta por organização. Quem cria fica como proprietário da conta.
        </p>

        <RegisterForm versions={{ terms: terms.version, privacy: privacy.version }} />

        <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
          Já tem conta?{" "}
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Entrar
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
