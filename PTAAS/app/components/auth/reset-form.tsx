"use client";

import { useState, type FormEvent } from "react";
import type { Route } from "next";
import Link from "next/link";
import { Field } from "@/components/ui/field";
import { AuthSubmit } from "./auth-submit";
import { FormAlert } from "./form-alert";
import { authErrorMessage, postJson } from "./auth-api";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const LINK_CLASS =
  "inline-flex min-h-11 items-center text-ember-text underline decoration-ember underline-offset-4 transition-colors duration-140 ease-smooth hover:text-alabaster-100";

const NETWORK_ERROR = "Sem conexão com o servidor. Verifique a rede e tente de novo.";

/** Passo 1: pede o link. A resposta é a mesma exista o e-mail ou não. */
export function ResetRequestForm() {
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const trimmed = email.trim();
    const nextError = EMAIL_RE.test(trimmed) ? null : "Indique um email válido.";
    setEmailError(nextError);
    setFormError(null);
    if (nextError) return;

    setPending(true);
    try {
      const result = await postJson("/api/auth/password-reset", { email: trimmed });
      if (!result.ok) {
        setFormError(authErrorMessage(result.status, result.body));
        return;
      }
      setSent(true);
    } catch {
      setFormError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="mt-6 flex flex-col gap-4" role="status">
        <p className="border border-void-700 bg-void-900 px-3 py-2 text-body text-alabaster-100">
          Se o email estiver cadastrado, enviamos um link para redefinir a senha. Ele vale por 1 hora e só funciona uma vez.
        </p>
        <Link href="/login" className={LINK_CLASS}>
          Voltar para entrar
        </Link>
      </div>
    );
  }

  return (
    <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      {formError ? <FormAlert>{formError}</FormAlert> : null}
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
        error={emailError ?? undefined}
        onChange={(event) => {
          setEmail(event.target.value);
          if (emailError) setEmailError(null);
          if (formError) setFormError(null);
        }}
      />
      <AuthSubmit pending={pending} className="mt-1">
        {pending ? "Enviando" : "Enviar link"}
      </AuthSubmit>
    </form>
  );
}

/** Passo 2: define a nova senha com o token do link. */
export function ResetConfirmForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [invalidLink, setInvalidLink] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;

    const nextPasswordError =
      password.length >= 12 && password.length <= 128 && PASSWORD_RE.test(password)
        ? null
        : "Use de 12 a 128 caracteres, com maiúscula, minúscula e número.";
    const nextConfirmError = confirm === password ? null : "As senhas não são iguais.";
    setPasswordError(nextPasswordError);
    setConfirmError(nextConfirmError);
    setFormError(null);
    if (nextPasswordError || nextConfirmError) return;

    setPending(true);
    try {
      const result = await postJson("/api/auth/password-reset/confirm", { token, password });
      if (result.ok) {
        setDone(true);
        return;
      }
      if (result.body?.code === "bad_request") {
        setInvalidLink(true);
        return;
      }
      setFormError(authErrorMessage(result.status, result.body));
    } catch {
      setFormError(NETWORK_ERROR);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="mt-6 flex flex-col gap-4" role="status">
        <p className="border border-void-700 bg-void-900 px-3 py-2 text-body text-alabaster-100">
          Senha redefinida. Por segurança, todas as sessões abertas foram encerradas.
        </p>
        <Link href="/login" className={LINK_CLASS}>
          Entrar com a nova senha
        </Link>
      </div>
    );
  }

  if (invalidLink) return <ResetLinkInvalid />;

  return (
    <form className="mt-6 flex flex-col gap-4" onSubmit={handleSubmit} noValidate>
      {formError ? <FormAlert>{formError}</FormAlert> : null}
      <Field
        label="Nova senha"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        disabled={pending}
        hint="12 a 128 caracteres, com maiúscula, minúscula e número."
        value={password}
        error={passwordError ?? undefined}
        onChange={(event) => {
          setPassword(event.target.value);
          if (passwordError) setPasswordError(null);
          if (formError) setFormError(null);
        }}
      />
      <Field
        label="Repita a senha"
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        disabled={pending}
        value={confirm}
        error={confirmError ?? undefined}
        onChange={(event) => {
          setConfirm(event.target.value);
          if (confirmError) setConfirmError(null);
          if (formError) setFormError(null);
        }}
      />
      <AuthSubmit pending={pending} className="mt-1">
        {pending ? "Salvando" : "Redefinir senha"}
      </AuthSubmit>
    </form>
  );
}

/** Token ausente, expirado ou já usado: o caminho é pedir outro link. */
export function ResetLinkInvalid() {
  return (
    <div className="mt-6 flex flex-col gap-4">
      <FormAlert>Este link expirou ou já foi usado.</FormAlert>
      <Link href={"/redefinir" as Route} className={LINK_CLASS}>
        Pedir um novo link
      </Link>
    </div>
  );
}
