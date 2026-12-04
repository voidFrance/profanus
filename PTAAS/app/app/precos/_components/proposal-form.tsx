"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Field } from "@/components/ui/field";
import { StatusGlyph } from "@/components/ui/status-mark";
import {
  CNPJ_LENGTH,
  formatCnpj,
  isValidCnpj,
  normalizeCnpj,
} from "@/lib/cnpj";
import { salesWhatsappHref } from "@/lib/sales";
import {
  PLANS,
  isBillingPeriod,
  isPlanCode,
  planCreditCount,
  type BillingPeriod,
  type PlanCode,
} from "../plans";

interface FieldErrors {
  name?: string;
  company?: string;
  cnpj?: string;
  targets?: string;
}

/** Teto só contra lixo digitado; escopo maior que isto é conversa de Enterprise. */
const MAX_TARGETS = 10_000;

function composeMessage(
  plan: PlanCode,
  period: BillingPeriod,
  name: string,
  company: string,
  cnpj: string,
  targets: number,
): string {
  const chosen = PLANS.find((p) => p.code === plan)!;
  return [
    `Olá, quero uma proposta do plano ${chosen.name}.`,
    `Período: ${period}`,
    `Nome: ${name}`,
    `Empresa: ${company}`,
    `CNPJ: ${cnpj}`,
    `Domínios previstos: ${targets}`,
  ].join("\n");
}

/** Lê ?plano= e ?periodo= sem tirar o formulário do HTML estático. */
function PlanFromUrl({
  onPlan,
  onPeriod,
}: {
  onPlan: (plan: PlanCode) => void;
  onPeriod: (period: BillingPeriod) => void;
}) {
  const searchParams = useSearchParams();
  const requested = searchParams.get("plano");
  const requestedPeriod = searchParams.get("periodo");
  useEffect(() => {
    if (isPlanCode(requested)) onPlan(requested);
    if (isBillingPeriod(requestedPeriod)) onPeriod(requestedPeriod);
  }, [requested, requestedPeriod, onPlan, onPeriod]);
  return null;
}

/** Pedido de proposta: compõe a mensagem e abre o WhatsApp de vendas. Nada é enviado nem guardado por este site. */
export function ProposalForm() {
  const [plan, setPlan] = useState<PlanCode>("continuo");
  const [period, setPeriod] = useState<BillingPeriod>("mensal");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [targets, setTargets] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [sentHref, setSentHref] = useState<string | null>(null);
  const cnpjValid = isValidCnpj(cnpj);

  function clearError(field: keyof FieldErrors) {
    if (!errors[field]) return;
    const next = { ...errors };
    delete next[field];
    setErrors(next);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const count = /^\d+$/.test(targets.trim()) ? Number(targets.trim()) : NaN;
    const next: FieldErrors = {};
    if (name.trim().length < 2) next.name = "Indique o seu nome.";
    if (company.trim().length < 2) next.company = "Indique o nome da empresa.";
    const cnpjChars = normalizeCnpj(cnpj).length;
    if (cnpjChars === 0) next.cnpj = "Indique o CNPJ da empresa.";
    else if (cnpjChars < CNPJ_LENGTH)
      next.cnpj = `O CNPJ tem 14 caracteres; faltam ${CNPJ_LENGTH - cnpjChars}.`;
    else if (!isValidCnpj(cnpj))
      next.cnpj = "Os dígitos verificadores não conferem. Revise o número.";
    if (!(count >= 1 && count <= MAX_TARGETS)) {
      next.targets = `Indique um número inteiro entre 1 e ${MAX_TARGETS.toLocaleString("pt-BR")}.`;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) {
      const first = (["name", "company", "cnpj", "targets"] as const).find(
        (k) => next[k],
      );
      document.getElementById(`proposta-${first}`)?.focus();
      return;
    }

    const href = salesWhatsappHref(
      composeMessage(
        plan,
        period,
        name.trim(),
        company.trim(),
        formatCnpj(cnpj),
        count,
      ),
    );
    setSentHref(href);
    const win = window.open(href, "_blank");
    if (win) win.opener = null;
    else window.location.href = href;
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={handleSubmit} noValidate>
      <Suspense fallback={null}>
        <PlanFromUrl onPlan={setPlan} onPeriod={setPeriod} />
      </Suspense>
      <fieldset className="flex min-w-0 flex-col gap-2">
        <legend className="mb-2 text-micro font-medium uppercase text-text-secondary">
          Plano
        </legend>
        <div className="grid grid-cols-2 gap-px border border-void-700 bg-void-700">
          {PLANS.map((p) => {
            const credits = planCreditCount(p);
            return (
              <label
                key={p.code}
                className={[
                  "relative flex min-w-0 cursor-pointer font-extrabold flex-col gap-1 bg-void-950 px-3 py-3",
                  "transition-[background-color,box-shadow] duration-140 ease-smooth hover:bg-void-900",
                  "has-checked:bg-void-900 has-checked:shadow-[inset_0_0_0_1px_var(--color-ember)]",
                  "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ember-hot",
                ].join(" ")}
              >
                <input
                  type="radio"
                  name="plano"
                  value={p.code}
                  checked={plan === p.code}
                  onChange={() => setPlan(p.code)}
                  className="sr-only"
                />
                <span className="font-mono text-micro font-medium uppercase text-alabaster-100">
                  {p.name}
                </span>
                <span className="font-mono text-micro tabular-nums text-alabaster-400">
                  {credits ? `${credits} créditos/mês` : "sob consulta"}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid items-start gap-5 sm:grid-cols-2">
        <Field
          id="proposta-name"
          label="Seu nome"
          autoComplete="name"
          required
          value={name}
          error={errors.name}
          onChange={(e) => {
            setName(e.target.value);
            clearError("name");
          }}
        />
        <Field
          id="proposta-company"
          label="Empresa"
          autoComplete="organization"
          required
          value={company}
          error={errors.company}
          onChange={(e) => {
            setCompany(e.target.value);
            clearError("company");
          }}
        />
        <Field
          id="proposta-cnpj"
          label="CNPJ"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="00.000.000/0000-00"
          maxLength={18}
          required
          value={cnpj}
          error={errors.cnpj}
          hint={
            cnpjValid
              ? "Dígitos verificadores conferem."
              : "Aceita também o CNPJ alfanumérico."
          }
          className="tabular-nums uppercase"
          adornment={
            cnpjValid ? (
              // Carimba o quadrado e desenha o visto: o mesmo sinal de "verificado" do console.
              <span className="status-stamp inline-flex">
                <StatusGlyph kind="verified" />
              </span>
            ) : null
          }
          onChange={(e) => {
            setCnpj(formatCnpj(e.target.value));
            clearError("cnpj");
          }}
        />

        <Field
          id="proposta-targets"
          label="Quantos domínios"
          inputMode="numeric"
          autoComplete="off"
          placeholder="5"
          hint="Só a quantidade. Os domínios são cadastrados dentro da conta, e nenhum é varrido antes de você provar a posse por DNS TXT, arquivo .well-known ou e-mail do domínio."
          required
          value={targets}
          error={errors.targets}
          onChange={(e) => {
            setTargets(e.target.value);
            clearError("targets");
          }}
        />
      </div>

      <div className="flex flex-col gap-3 border-t border-void-700 pt-5">
        <button
          type="submit"
          className="inline-flex h-11 items-center justify-center gap-2 border border-ember bg-ember px-5 font-mono text-micro font-medium uppercase text-on-ember transition-[background-color,color] duration-140 ease-smooth hover:bg-ember-hot focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot active:translate-y-px active:bg-blood active:text-alabaster-100 sm:w-fit"
        >
          Enviar pedido pelo WhatsApp
          <span aria-hidden="true">↗</span>
        </button>
        <p className="text-micro normal-case tracking-normal text-alabaster-400">
          O WhatsApp abre com o pedido escrito; você revisa e envia. Este site
          não guarda os dados.
        </p>
        <p
          role="status"
          className="text-micro normal-case tracking-normal text-alabaster-300"
        >
          {sentHref ? (
            <>
              Pedido aberto no WhatsApp. Se a janela não abriu,{" "}
              <a
                href={sentHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-ember-text underline underline-offset-4"
              >
                abra o pedido por este link
              </a>
              .
            </>
          ) : null}
        </p>
      </div>
    </form>
  );
}
