"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { csrfHeaders } from "@/app/(app)/assets/csrf";
import { Frame } from "@/components/hud/frame";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  API_MAX_ADJUSTMENT,
  REASON_MAX_LENGTH,
  REASON_MIN_LENGTH,
  computeSignedDelta,
  formatInt,
  validateCreditForm,
  type AdminOrgListItem,
  type CreditDirection,
  type CreditFormErrors,
  type CreditFormField,
} from "../_lib/format";

export interface CreditAdjustmentFormProps {
  onAdjusted: () => void | Promise<void>;
  orgs?: readonly AdminOrgListItem[] | undefined;
  selectedOrgId?: string | undefined;
  onSelectOrg?: ((orgId: string) => void) | undefined;
}

interface CreditAdjustmentReceipt {
  id: number;
  orgId: string;
  delta: number;
  balance: number;
  reason: string;
}

interface CreditAdjustmentFailure {
  id: number;
  title: string;
  message: string;
  showLoginLink: boolean;
}

const DIRECTION_OPTIONS: readonly {
  value: CreditDirection;
  label: string;
}[] = [
  { value: "grant", label: "CONCEDER (+)" },
  { value: "revoke", label: "ESTORNAR (-)" },
];

const UNCERTAIN_OUTCOME_TITLE =
  "RESPOSTA INCERTA — NÃO REENVIE SEM CONFERIR";
const UNCERTAIN_OUTCOME_MESSAGE =
  "A resposta do servidor não foi confirmada. A mesma chave de idempotência será mantida se você repetir exatamente este payload — a leitura acima foi atualizada.";

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readServerMessage(body: unknown): string | null {
  if (!isPlainRecord(body)) return null;
  if (typeof body.message !== "string") return null;
  const trimmed = body.message.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readServerBalance(body: unknown): number | null {
  if (!isPlainRecord(body)) return null;
  if (typeof body.balance !== "number" || !Number.isFinite(body.balance)) {
    return null;
  }
  return body.balance;
}

function parseRetryAfterSeconds(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const trimmed = headerValue.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const seconds = Number(trimmed);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

const SERVER_FIELD_ERROR_MESSAGES: Record<CreditFormField, string> = {
  orgId: "UUID de organização inválido.",
  amount: "Quantidade inválida. Informe um número inteiro diferente de zero.",
  reason: `Motivo inválido. Use entre ${REASON_MIN_LENGTH} e ${REASON_MAX_LENGTH} caracteres.`,
};

function mapServerValidationIssues(body: unknown): {
  errors: CreditFormErrors;
  firstInvalidField: CreditFormField | null;
} {
  const errors: CreditFormErrors = {};
  if (!isPlainRecord(body)) {
    return { errors, firstInvalidField: null };
  }

  const rawIssues = Array.isArray(body.issues)
    ? body.issues
    : typeof body.field === "string"
      ? [{ field: body.field }]
      : [];

  for (const item of rawIssues) {
    if (!isPlainRecord(item)) continue;
    const field = typeof item.field === "string" ? item.field : "";

    if (field === "orgId" && errors.orgId === undefined) {
      errors.orgId = SERVER_FIELD_ERROR_MESSAGES.orgId;
    } else if (
      (field === "delta" || field === "amount") &&
      errors.amount === undefined
    ) {
      errors.amount = SERVER_FIELD_ERROR_MESSAGES.amount;
    } else if (field === "reason" && errors.reason === undefined) {
      errors.reason = SERVER_FIELD_ERROR_MESSAGES.reason;
    }
  }

  const firstInvalidField: CreditFormField | null =
    errors.orgId !== undefined
      ? "orgId"
      : errors.amount !== undefined
        ? "amount"
        : errors.reason !== undefined
          ? "reason"
          : null;

  return { errors, firstInvalidField };
}

function formatSignedDelta(delta: number): string {
  const sign = delta > 0 ? "+" : "-";
  return `${sign}${formatInt(Math.abs(delta))}`;
}

export function CreditAdjustmentForm({
  onAdjusted,
  orgs = [],
  selectedOrgId,
  onSelectOrg,
}: CreditAdjustmentFormProps) {
  const [orgId, setOrgId] = useState(selectedOrgId ?? "");
  const [direction, setDirection] = useState<CreditDirection>("grant");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [fieldErrors, setFieldErrors] = useState<CreditFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<CreditAdjustmentReceipt | null>(null);
  const [submitError, setSubmitError] =
    useState<CreditAdjustmentFailure | null>(null);

  useEffect(() => {
    if (selectedOrgId !== undefined && selectedOrgId !== orgId) {
      setOrgId(selectedOrgId);
      setFieldErrors((prev) => {
        if (prev.orgId === undefined) return prev;
        const next = { ...prev };
        delete next.orgId;
        return next;
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedOrgId]);

  const selectedOrg = orgs.find((o) => o.id.toLowerCase() === orgId.trim().toLowerCase()) ?? null;

  const inFlightRef = useRef(false);
  const feedbackSeqRef = useRef(0);
  // Mesma chave enquanto o payload não muda: reenviar após falha de rede não duplica o ajuste.
  const idempotencyRef = useRef<{ payload: string; key: string } | null>(null);
  const orgIdRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);

  const reasonId = useId();
  const reasonErrorId = `${reasonId}-error`;
  const reasonHintId = `${reasonId}-hint`;

  const signedDelta = computeSignedDelta(direction, amount);
  const hasReasonError = Boolean(fieldErrors.reason);
  const reasonDescribedBy = hasReasonError ? reasonErrorId : reasonHintId;

  function clearFieldError(field: CreditFormField) {
    setFieldErrors((prev) => {
      if (prev[field] === undefined) return prev;
      const next: CreditFormErrors = { ...prev };
      delete next[field];
      return next;
    });
  }

  function focusField(field: CreditFormField | null) {
    if (field === "orgId") {
      orgIdRef.current?.focus();
    } else if (field === "amount") {
      amountRef.current?.focus();
    } else if (field === "reason") {
      reasonRef.current?.focus();
    }
  }

  function nextFeedbackId(): number {
    feedbackSeqRef.current += 1;
    return feedbackSeqRef.current;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlightRef.current) return;

    const validation = validateCreditForm({
      orgId,
      direction,
      amount,
      reason,
    });

    if (!validation.ok) {
      setFieldErrors(validation.errors);
      setSubmitError(null);
      focusField(validation.firstInvalidField);
      return;
    }

    inFlightRef.current = true;
    setIsSubmitting(true);
    setFieldErrors({});
    setSubmitError(null);
    setReceipt(null);

    const payloadJson = JSON.stringify(validation.payload);
    if (idempotencyRef.current?.payload !== payloadJson) {
      idempotencyRef.current = { payload: payloadJson, key: crypto.randomUUID() };
    }

    try {
      const response = await fetch("/api/admin/credits", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyRef.current.key,
          ...csrfHeaders(),
        },
        body: payloadJson,
      });

      const body: unknown = await response.json().catch(() => null);

      if (response.status === 201 || response.ok) {
        const balance = readServerBalance(body);
        if (balance === null) {
          void Promise.resolve(onAdjusted()).catch(() => {});
          setSubmitError({
            id: nextFeedbackId(),
            title: "RESPOSTA INVÁLIDA DO SERVIDOR",
            message:
              "O servidor não retornou o saldo atualizado da organização. A leitura acima foi atualizada — confira antes de tentar novamente.",
            showLoginLink: false,
          });
          return;
        }

        // Ajuste concluído: um novo envio igual é outro ajuste, com chave nova.
        idempotencyRef.current = null;
        setReceipt({
          id: nextFeedbackId(),
          orgId: validation.payload.orgId,
          delta: validation.payload.delta,
          balance,
          reason: validation.payload.reason,
        });
        setAmount("");
        setReason("");
        void Promise.resolve(onAdjusted()).catch(() => {});
        return;
      }

      if (response.status === 409) {
        const serverMessage = readServerMessage(body);
        setSubmitError({
          id: nextFeedbackId(),
          title: "AJUSTE RECUSADO",
          message:
            serverMessage ??
            "Conflito ao aplicar o ajuste na carteira da organização.",
          showLoginLink: false,
        });
        return;
      }

      if (response.status === 400) {
        const mapped = mapServerValidationIssues(body);
        if (mapped.firstInvalidField !== null) {
          setFieldErrors(mapped.errors);
          focusField(mapped.firstInvalidField);
        }
        setSubmitError({
          id: nextFeedbackId(),
          title: "DADOS INVÁLIDOS",
          message: "Revise os campos destacados antes de reenviar.",
          showLoginLink: false,
        });
        return;
      }

      if (response.status === 401) {
        setSubmitError({
          id: nextFeedbackId(),
          title: "SESSÃO EXPIRADA",
          message:
            "Sessão expirada. Entre novamente para registrar o ajuste.",
          showLoginLink: true,
        });
        return;
      }

      if (response.status === 403) {
        setSubmitError({
          id: nextFeedbackId(),
          title: "ACESSO NEGADO",
          message:
            "Acesso negado. Apenas operadores do sistema com sessão válida podem ajustar créditos.",
          showLoginLink: false,
        });
        return;
      }

      if (response.status === 429) {
        const retryAfter = parseRetryAfterSeconds(
          response.headers.get("retry-after"),
        );
        const message =
          retryAfter !== null
            ? `Limite de ajustes atingido. Aguarde ${retryAfter}s antes de tentar novamente.`
            : "Limite de ajustes atingido. Aguarde um minuto antes de tentar novamente.";
        setSubmitError({
          id: nextFeedbackId(),
          title: "LIMITE DE REQUISIÇÕES EXCEDIDO",
          message,
          showLoginLink: false,
        });
        return;
      }

      void Promise.resolve(onAdjusted()).catch(() => {});
      setSubmitError({
        id: nextFeedbackId(),
        title: UNCERTAIN_OUTCOME_TITLE,
        message: UNCERTAIN_OUTCOME_MESSAGE,
        showLoginLink: false,
      });
    } catch {
      void Promise.resolve(onAdjusted()).catch(() => {});
      setSubmitError({
        id: nextFeedbackId(),
        title: UNCERTAIN_OUTCOME_TITLE,
        message: UNCERTAIN_OUTCOME_MESSAGE,
        showLoginLink: false,
      });
    } finally {
      inFlightRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section aria-labelledby="admin-credits-heading">
      <Frame
        variant="flush"
        header={<span id="admin-credits-heading">/04  AJUSTE DE CRÉDITOS</span>}
        meta={
          <>
            <span className="sm:hidden">AUDITADO</span>
            <span className="hidden sm:inline">AUDITADO · IDEMPOTENTE</span>
          </>
        }
      >
        <form
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5 p-4 sm:p-6"
        >
          {receipt !== null ? (
            <div
              key={receipt.id}
              role="status"
              aria-live="polite"
              className="fx-print space-y-2 border border-void-700 border-t-2 border-t-state-verified bg-void-950 p-4"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="size-1.5 shrink-0 bg-state-verified"
                />
                <span className="hud-micro text-state-verified">
                  AJUSTE REGISTRADO
                </span>
              </div>
              <p className="font-text text-body text-alabaster-300">
                Saldo atual da organização:{" "}
                <strong className="font-mono text-h3 font-bold tabular-nums text-state-verified">
                  {formatInt(receipt.balance)} créditos
                </strong>
              </p>
              <p className="break-words font-mono text-micro tabular-nums text-alabaster-400">
                ORG {receipt.orgId} · LANÇAMENTO{" "}
                {formatSignedDelta(receipt.delta)} CRÉDITOS · MOTIVO:{" "}
                {receipt.reason}
              </p>
            </div>
          ) : null}

          {submitError !== null ? (
            <div
              key={submitError.id}
              role="alert"
              className="fx-print space-y-3 border border-void-700 border-t-2 border-t-sev-critical bg-void-950 p-4"
            >
              <div className="space-y-1">
                <p className="hud-micro text-ember-text">{submitError.title}</p>
                <p className="break-words font-text text-body text-alabaster-100">
                  {submitError.message}
                </p>
              </div>
              {submitError.showLoginLink ? (
                <div>
                  <Link
                    href="/login"
                    className={buttonClasses({ variant: "outline", size: "sm" })}
                  >
                    Entrar novamente
                  </Link>
                </div>
              ) : null}
            </div>
          ) : null}

          {orgs.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-2">
              <label
                htmlFor="admin-credit-org-picker"
                className="text-micro font-medium uppercase text-text-secondary"
              >
                Selecionar cliente da carteira
              </label>
              <select
                id="admin-credit-org-picker"
                disabled={isSubmitting}
                value={selectedOrg?.id ?? ""}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setOrgId(nextId);
                  onSelectOrg?.(nextId);
                  clearFieldError("orgId");
                }}
                className="h-10 w-full rounded-none border border-line-ui bg-void-900 px-3 font-mono text-body text-text-primary focus-visible:border-ember-hot focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot disabled:cursor-not-allowed disabled:opacity-60"
              >
                <option value="">Escolha um cliente ou cole o UUID abaixo...</option>
                {orgs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} ({o.slug}) — saldo: {formatInt(o.balance)} créd.
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <Field
            ref={orgIdRef}
            label="ID da organização (UUID)"
            name="orgId"
            placeholder="00000000-0000-0000-0000-000000000000"
            autoComplete="off"
            spellCheck={false}
            required
            disabled={isSubmitting}
            value={orgId}
            onChange={(event) => {
              setOrgId(event.target.value);
              onSelectOrg?.(event.target.value);
              clearFieldError("orgId");
            }}
            error={fieldErrors.orgId}
            hint="UUID exato da organização cuja carteira será ajustada."
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <fieldset
              disabled={isSubmitting}
              className="flex min-w-0 flex-col gap-2"
            >
              <legend className="mb-2 text-micro font-medium uppercase text-text-secondary">
                Operação
              </legend>
              <div className="grid grid-cols-2 gap-px border border-line-ui bg-void-700">
                {DIRECTION_OPTIONS.map((option) => {
                  const selected = direction === option.value;
                  return (
                    <label
                      key={option.value}
                      className={[
                        "relative flex h-11 cursor-pointer select-none items-center justify-center gap-2 px-3 font-mono text-micro font-semibold uppercase transition-colors duration-(--motion-dur-1) ease-out sm:h-10",
                        "focus-within:z-10 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ember-hot",
                        isSubmitting ? "cursor-not-allowed opacity-60" : "",
                        selected
                          ? "bg-void-800 text-alabaster-100"
                          : "bg-void-900 text-alabaster-400 hover-fine:bg-void-850 hover-fine:text-alabaster-300",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      <input
                        type="radio"
                        name="direction"
                        value={option.value}
                        checked={selected}
                        disabled={isSubmitting}
                        onChange={() => setDirection(option.value)}
                        className="sr-only"
                      />
                      {selected ? (
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 bg-ember"
                        />
                      ) : null}
                      <span>{option.label}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Field
              ref={amountRef}
              label="Quantidade (créditos)"
              name="amount"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="100"
              autoComplete="off"
              required
              disabled={isSubmitting}
              value={amount}
              onChange={(event) => {
                setAmount(event.target.value);
                clearFieldError("amount");
              }}
              error={fieldErrors.amount}
              hint={`Inteiro positivo (1 a ${formatInt(API_MAX_ADJUSTMENT)}).`}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border border-void-700 bg-void-950 px-3 py-2.5 font-mono text-micro tabular-nums">
            <span className="uppercase text-alabaster-400">
              LANÇAMENTO PREVISTO
            </span>
            {signedDelta !== null ? (
              <div className="flex flex-wrap items-center gap-3">
                <span
                  className={
                    signedDelta > 0
                      ? "font-semibold text-state-verified"
                      : "font-semibold text-ember-text"
                  }
                >
                  {formatSignedDelta(signedDelta)} créditos
                </span>
                {selectedOrg ? (
                  <span className="text-alabaster-300">
                    ({formatInt(selectedOrg.balance)} →{" "}
                    <strong
                      className={
                        selectedOrg.balance + signedDelta < 0
                          ? "text-ember-text"
                          : "text-alabaster-100"
                      }
                    >
                      {formatInt(selectedOrg.balance + signedDelta)}
                    </strong>
                    )
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="text-alabaster-400">
                informe quantidade inteira &gt;= 1
              </span>
            )}
          </div>

          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor={reasonId}
                className="text-micro font-medium uppercase text-text-secondary"
              >
                MOTIVO
                <span aria-hidden="true" className="ml-1 text-sev-critical">
                  *
                </span>
              </label>
              <span
                className={`font-mono text-micro tabular-nums ${
                  hasReasonError ? "text-ember-text" : "text-alabaster-400"
                }`}
              >
                {reason.length}/{REASON_MAX_LENGTH}
              </span>
            </div>
            <textarea
              ref={reasonRef}
              id={reasonId}
              name="reason"
              rows={3}
              maxLength={REASON_MAX_LENGTH}
              required
              disabled={isSubmitting}
              value={reason}
              onChange={(event) => {
                setReason(event.target.value);
                clearFieldError("reason");
              }}
              placeholder="Ex.: bonificação contratual Q4 ou estorno de cobrança duplicada"
              aria-invalid={hasReasonError ? true : undefined}
              aria-describedby={reasonDescribedBy}
              className={[
                "w-full min-w-0 resize-y rounded-none border bg-void-900 px-3 py-2.5 font-mono text-body text-text-primary",
                "placeholder:text-text-meta",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ember-hot",
                "disabled:cursor-not-allowed disabled:border-void-700 disabled:bg-void-950 disabled:text-text-meta",
                "transition-colors duration-(--motion-dur-1) ease-out",
                hasReasonError
                  ? "border-sev-critical focus-visible:border-sev-critical"
                  : "border-line-ui hover-fine:border-text-meta focus-visible:border-ember-hot",
              ].join(" ")}
            />
            {hasReasonError ? (
              <p
                key={fieldErrors.reason}
                id={reasonErrorId}
                role="alert"
                className="fx-print text-micro uppercase text-ember-text"
              >
                ERRO — {fieldErrors.reason}
              </p>
            ) : (
              <p id={reasonHintId} className="text-micro text-text-meta">
                Obrigatório ({REASON_MIN_LENGTH} a {REASON_MAX_LENGTH}{" "}
                caracteres).
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 border-t border-void-700 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="font-mono text-micro text-alabaster-400">
              Lançamento auditado e registrado no histórico de créditos.
            </p>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={isSubmitting}
              className="w-full sm:w-auto"
            >
              {direction === "grant" ? "Conceder créditos" : "Estornar créditos"}
            </Button>
          </div>
        </form>
      </Frame>
    </section>
  );
}
