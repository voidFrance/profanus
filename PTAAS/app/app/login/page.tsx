import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthBrand, AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Entrar",
  description: "Entre no console da sua organização no Profanus.",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <AuthShell pose="observar">
      <section aria-labelledby="login-title">
        <AuthBrand />
        <h1 id="login-title" className="text-[32px] font-semibold leading-tight tracking-[-0.03em] text-fg">
          Entrar
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-fg-2">
          Acesse o console da sua organização. A sessão fica salva neste dispositivo.
        </p>

        <Suspense fallback={<p className="mt-8 text-sm text-fg-3">Carregando formulário…</p>}>
          <LoginForm />
        </Suspense>

        <p className="mt-8 border-t border-border pt-6 text-[14px] leading-relaxed text-fg-2">
          Ainda não tem conta?{" "}
          <Link
            href="/registro"
            className="font-medium text-accent-fg underline decoration-ember/40 underline-offset-4 transition-colors duration-(--motion-dur-2) hover-fine:text-fg"
          >
            Criar organização
          </Link>
        </p>
      </section>
    </AuthShell>
  );
}
