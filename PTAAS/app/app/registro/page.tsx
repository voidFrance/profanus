import type { Metadata } from "next";
import Link from "next/link";
import { AuthBrand, AuthShell } from "@/components/auth/auth-shell";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = {
  title: "Criar organização",
  description: "Crie a organização e a primeira conta no Profanus.",
  robots: { index: false, follow: false },
};

export default function RegisterPage() {
  return (
    <AuthShell pose="apresentar">
      <section aria-labelledby="register-title">
        <AuthBrand />
        <h1 id="register-title" className="text-[32px] font-semibold leading-tight tracking-[-0.03em] text-fg">
          Criar organização
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">
          Uma conta por organização. Quem cria fica como proprietário. Não pedimos cartão.
        </p>

        <RegisterForm />

        <p className="mt-8 border-t border-border pt-6 text-[14px] leading-relaxed text-fg-2">
          Já tem conta?{" "}
          <Link
            href="/login"
            className="font-medium text-accent-fg underline decoration-ember/40 underline-offset-4 transition-colors duration-(--motion-dur-2) hover-fine:text-fg"
          >
            Entrar
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
