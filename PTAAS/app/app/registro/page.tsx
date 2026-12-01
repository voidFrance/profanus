import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { Frame } from "@/components/hud/frame";
import { BrandLockup } from "@/components/auth/brand-lockup";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Criar organização",
  description: "Cria a organização e a primeira conta no Profanus.",
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <AuthShell>
      <Frame className="w-full">
      <section aria-labelledby="register-title" className="p-5 md:p-8">
        <BrandLockup />

        <h1
          id="register-title"
          className="mt-6 font-display text-h2 uppercase text-alabaster-100"
        >
          Criar organização
        </h1>
        <p className="mt-2 text-body text-alabaster-300">
          Uma conta por organização. Quem cria fica como proprietário da conta.
        </p>

        <RegisterForm />

        <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
          Já tens conta?{" "}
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
