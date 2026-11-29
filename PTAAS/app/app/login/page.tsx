import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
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
      <section
        aria-labelledby="login-title"
        className="dialog-in surface-forged w-full max-w-[420px] rounded-lg border border-blood/40 p-6 shadow-md sm:p-8"
      >
        <BrandLockup />

        <h1
          id="login-title"
          className="mt-6 text-[28px] font-medium leading-tight tracking-[-0.03em] text-alabaster-100"
        >
          Entrar
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-alabaster-300">
          Acede ao console da tua organização. A sessão fica neste dispositivo.
        </p>

        <Suspense
          fallback={<p className="mt-6 text-sm text-alabaster-400">A carregar formulário…</p>}
        >
          <LoginForm />
        </Suspense>

        <p className="mt-6 border-t border-void-800 pt-5 text-[13px] leading-relaxed text-alabaster-300">
          Ainda não tens conta?{" "}
          <Link
            href="/registro"
            className="rounded-sm text-ember-hot underline decoration-ember/40 underline-offset-4 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 hover-fine:decoration-ember-hot"
          >
            Criar organização
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
