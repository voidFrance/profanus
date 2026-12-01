import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Frame } from "@/components/hud/frame";
import { BrandLockup } from "@/components/auth/brand-lockup";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entra no console da tua organização no Profanus.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <AuthShell>
      <Frame className="w-full">
      <section aria-labelledby="login-title" className="p-5 md:p-8">
        <BrandLockup />

        <h1
          id="login-title"
          className="mt-6 font-display text-h2 uppercase text-alabaster-100"
        >
          Entrar
        </h1>
        <p className="mt-2 text-body text-alabaster-300">
          Acede ao console da tua organização. A sessão fica neste dispositivo.
        </p>

        <Suspense
          fallback={<p className="mt-6 text-body text-alabaster-400">A carregar formulário…</p>}
        >
          <LoginForm />
        </Suspense>

        <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
          Ainda não tens conta?{" "}
          <Link
            href="/registro"
            className="text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Criar organização
          </Link>
        </p>
      </section>
      </Frame>
    </AuthShell>
  );
}
