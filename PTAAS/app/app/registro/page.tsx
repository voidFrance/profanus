import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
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
      <section
        aria-labelledby="register-title"
        className="dialog-in surface-forged w-full max-w-[420px] rounded-lg border border-blood/40 p-6 shadow-md sm:p-8"
      >
        <BrandLockup />

        <h1
          id="register-title"
          className="mt-6 text-[28px] font-medium leading-tight tracking-[-0.03em] text-alabaster-100"
        >
          Criar organização
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-alabaster-300">
          Uma conta por organização. Quem cria fica como proprietário da conta.
        </p>

        <RegisterForm />

        <p className="mt-6 border-t border-void-800 pt-5 text-[13px] leading-relaxed text-alabaster-300">
          Já tens conta?{" "}
          <Link
            href="/login"
            className="rounded-sm text-ember-hot underline decoration-ember/40 underline-offset-4 transition-colors duration-(--motion-dur-2) ease-out hover-fine:text-alabaster-100 hover-fine:decoration-ember-hot"
          >
            Entrar
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
