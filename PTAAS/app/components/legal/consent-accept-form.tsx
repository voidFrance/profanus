"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthSubmit } from "@/components/auth/auth-submit";
import { FormAlert } from "@/components/auth/form-alert";
import { authErrorMessage, postJson } from "@/components/auth/auth-api";
import { ConsentCheckbox, type ConsentVersions } from "@/components/auth/consent-checkbox";

const CONSENT_HINT = "Marque o aceite para continuar no console.";
const CONSENT_STALE = "Os Termos mudaram enquanto a página estava aberta. Recarregue e leia a versão nova.";

/** Aceite pedido a quem já tem conta e ainda não aceitou a versão corrente. */
export function ConsentAcceptForm({ versions }: { versions: ConsentVersions }) {
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    if (!accepted) {
      setFieldError(CONSENT_HINT);
      return;
    }
    setPending(true);
    setFormError(null);
    try {
      const result = await postJson("/api/consents", {
        acceptedTerms: versions.terms,
        acceptedPrivacy: versions.privacy,
      });
      if (result.ok) {
        router.replace("/dashboard");
        router.refresh();
        return;
      }
      if (result.body?.field) setFieldError(CONSENT_STALE);
      else setFormError(authErrorMessage(result.status, result.body));
    } catch {
      setFormError("Sem ligação ao servidor. Tente de novo.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-5">
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <ConsentCheckbox
        versions={versions}
        checked={accepted}
        disabled={pending}
        error={fieldError}
        onChange={(value) => {
          setAccepted(value);
          setFieldError(undefined);
        }}
      />
      <AuthSubmit pending={pending}>Aceitar e continuar</AuthSubmit>
    </form>
  );
}
