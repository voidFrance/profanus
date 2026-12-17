import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entre no console da sua organização no Profanus.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <AuthShell>
      <section aria-labelledby="login-title">
        <h1
          id="login-title"
          className="text-balance text-[40px] font-semibold leading-[44px] tracking-[-0.03em] text-alabaster-100"
        >
          Entrar
        </h1>
        <p className="mt-3 text-base leading-6 text-alabaster-300">
          Acesse o console da sua organização. A sessão fica neste dispositivo.
        </p>

        <Suspense
          fallback={<p className="mt-6 text-body text-alabaster-400">Carregando formulário…</p>}
        >
          <LoginForm />
        </Suspense>

        <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
          Ainda não tem conta?{" "}
          <Link
            href="/registro"
            className="inline-flex min-h-11 items-center text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
          >
            Criar organização
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
