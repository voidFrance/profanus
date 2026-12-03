"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/ui/field";
import { AuthSubmit } from "./auth-submit";
import { ConsentCheckbox, type ConsentVersions } from "./consent-checkbox";
import { FormAlert } from "./form-alert";
import { authErrorMessage, postJson, type AuthFailureBody } from "./auth-api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldErrors {
  email?: string;
  orgName?: string;
  consent?: string;
}

const CONSENT_HINT = "Aceite os Termos e a Política de Privacidade para criar a conta.";
const CONSENT_STALE = "Os Termos mudaram enquanto a página estava aberta. Recarregue e aceite a versão nova.";

/** Traduz os `issues` do zod (mensagens em inglês) para erros por campo em pt-BR. */
function serverFieldErrors(body: AuthFailureBody | null): FieldErrors {
  const issues = body?.issues;
  const errors: FieldErrors = {};
  if (issues?.email) errors.email = "Indique um email válido.";
  if (issues?.orgName) errors.orgName = "Indique o nome da organização (2 a 100 caracteres).";
  if (body?.field === "acceptedTerms" || body?.field === "acceptedPrivacy") errors.consent = CONSENT_STALE;
  return errors;
}

export function RegisterForm({ versions }: { versions: ConsentVersions }) {
  const [sent, setSent] = useState(false);
  const [orgName, setOrgName] = useState("");
  const [email, setEmail] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function clearFieldError(field: keyof FieldErrors) {
    if (fieldErrors[field] === undefined) return;
    const next = { ...fieldErrors };
    delete next[field];
    setFieldErrors(next);
  }

  function validate(): FieldErrors {
    const errors: FieldErrors = {};
    const trimmedName = orgName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2 || trimmedName.length > 100) {
      errors.orgName = "Indique o nome da organização (2 a 100 caracteres).";
    }
    if (!EMAIL_RE.test(trimmedEmail)) {
      errors.email = "Indique um email válido.";
    }
    if (!accepted) errors.consent = CONSENT_HINT;
    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const errors = validate();
    setFieldErrors(errors);
    setFormError(null);
    if (Object.keys(errors).length > 0) return;

    setPending(true);
    try {
      const result = await postJson("/api/auth/register", {
        orgName: orgName.trim(),
        email: email.trim(),
        acceptedTerms: versions.terms,
        acceptedPrivacy: versions.privacy,
      });
      if (!result.ok) {
        const perField = serverFieldErrors(result.body);
        if (Object.keys(perField).length > 0) {
          setFieldErrors(perField);
          return;
        }
        setFormError(authErrorMessage(result.status, result.body));
        return;
      }
      setSent(true);
    } catch {
      setFormError("Sem conexão com o servidor. Verifique a rede e tente de novo.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div
        role="status"
        className="mt-6 border border-line-ui bg-void-900 p-4 font-mono text-body text-text-primary"
      >
        <p>Verifique seu e-mail para ativar a conta e definir a senha.</p>
        <p className="mt-2 text-text-secondary">
          O link vale 24 horas. Se o e-mail já tiver conta, enviamos uma orientação de acesso.
        </p>
      </div>
    );
  }

  return (
    <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      <Field
        label="Organização"
        name="orgName"
        type="text"
        autoComplete="organization"
        required
        disabled={pending}
        value={orgName}
        error={fieldErrors.orgName}
        onChange={(event) => {
          setOrgName(event.target.value);
          clearFieldError("orgName");
          if (formError) setFormError(null);
        }}
      />

      <Field
        label="Email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        disabled={pending}
        value={email}
        error={fieldErrors.email}
        onChange={(event) => {
          setEmail(event.target.value);
          clearFieldError("email");
          if (formError) setFormError(null);
        }}
      />

      <ConsentCheckbox
        checked={accepted}
        disabled={pending}
        error={fieldErrors.consent}
        onChange={(value) => {
          setAccepted(value);
          clearFieldError("consent");
          if (formError) setFormError(null);
        }}
      />

      <AuthSubmit pending={pending} className="mt-1">
        {pending ? "A criar organização" : "Criar organização"}
      </AuthSubmit>
    </form>
  );
}
