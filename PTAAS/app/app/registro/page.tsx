import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/auth/auth-shell";
import { Frame } from "@/components/hud/frame";
import { BrandLockup } from "@/components/auth/brand-lockup";
import { RegisterForm } from "@/components/auth/register-form";
import { currentTerms } from "@/lib/consent";
import {
  PLANS,
  isBillingPeriod,
  isPlanCode,
  planPriceLabel,
} from "@/app/precos/plans";

export const metadata: Metadata = {
  title: "Criar conta",
  description: "Crie a organização e a primeira conta no Profanus.",
  robots: { index: false, follow: false },
};

// A versão a aceitar vem do banco a cada pedido: publicar Termos novos não exige build.
export const dynamic = "force-dynamic";

interface RegisterPageProps {
  searchParams: Promise<{
    plano?: string | string[];
    periodo?: string | string[];
  }>;
}

function singleParam(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const [terms, privacy, params] = await Promise.all([
    currentTerms("terms"),
    currentTerms("privacy"),
    searchParams,
  ]);

  const rawPlano = singleParam(params.plano);
  const rawPeriodo = singleParam(params.periodo);
  const selectedPlan = isPlanCode(rawPlano)
    ? PLANS.find((plan) => plan.code === rawPlano) ?? null
    : null;
  const selectedPeriod = isBillingPeriod(rawPeriodo) ? rawPeriodo : "mensal";

  return (
    <AuthShell>
      <Frame className="w-full">
      <section aria-labelledby="register-title" className="p-5 md:p-8">
        <BrandLockup />

        <h1
          id="register-title"
          className="mt-6 font-display text-h2 uppercase text-alabaster-100"
        >
          Criar conta
        </h1>
        <p className="mt-2 text-body text-alabaster-300">
          Você será o responsável pela organização. Vamos enviar um link por e-mail para ativar sua conta e criar sua senha.
        </p>

        {selectedPlan ? (
          <div
            aria-label="Plano selecionado"
            className="mt-5 border border-line-ui bg-void-900 p-4 font-mono text-micro text-alabaster-200"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-semibold uppercase text-alabaster-100">
                Plano {selectedPlan.name} · {selectedPeriod}
              </p>
              <p className="tabular-nums text-alabaster-300">
                {planPriceLabel(selectedPlan, selectedPeriod)}
              </p>
            </div>
            {selectedPeriod === "anual" ? (
              <p className="mt-2 font-text text-micro normal-case tracking-normal leading-5 text-alabaster-300">
                No checkout self-serve via Pix, os pacotes são cobrados por mês/avulso. Para contrato anual, solicite proposta em{" "}
                <Link
                  href={`/precos?plano=${selectedPlan.code}&periodo=anual#proposta`}
                  className="text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100"
                >
                  /precos?plano={selectedPlan.code}&amp;periodo=anual#proposta
                </Link>
                .
              </p>
            ) : null}
          </div>
        ) : null}

        <RegisterForm versions={{ terms: terms.version, privacy: privacy.version }} />

        <p className="mt-6 border-t border-void-700 pt-5 text-body text-alabaster-300">
          Já tem conta?{" "}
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
