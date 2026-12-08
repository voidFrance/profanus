"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BtnIcon, Button, type ButtonVariant } from "@/components/ui/button";
import { csrfHeaders } from "@/app/(app)/assets/csrf";

type RunProfile = "quick" | "standard" | "deep";

interface RescanError {
  code: string;
  message: string;
  acceptAt?: string | undefined;
  required?: number | undefined;
  balance?: number | undefined;
}

interface ApiResponse {
  runId?: string;
  state?: string;
  code?: string;
  message?: string;
  acceptAt?: string;
  required?: number;
  balance?: number;
}

function actionForError(
  err: RescanError,
  assetId: string,
): { href: string; label: string } | null {
  switch (err.code) {
    case "consent_required":
      return { href: err.acceptAt ?? "/termos", label: "Aceitar os termos" };
    case "insufficient_credits":
      return { href: "/creditos", label: "Comprar créditos" };
    case "authorization_missing":
    case "authorization_expired":
      return { href: `/assets/${assetId}#asset-auth-title`, label: "Declarar autorização" };
    case "ownership_unproven":
      return { href: `/assets/${assetId}#asset-verify-section`, label: "Verificar posse" };
    default:
      return null;
  }
}

export function RescanButton({
  assetId,
  profile = "standard",
  disabled = false,
  variant = "outline",
}: {
  assetId: string;
  profile?: RunProfile;
  disabled?: boolean;
  variant?: ButtonVariant;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [failure, setFailure] = useState<RescanError | null>(null);

  async function handleRescan() {
    if (busy || disabled) return;
    setBusy(true);
    setFailure(null);
    setRequested(false);

    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
          ...csrfHeaders(),
        },
        body: JSON.stringify({ assetId, profile }),
      });

      const body = (await response.json().catch(() => null)) as ApiResponse | null;

      if (response.status === 201 || (response.ok && body?.runId)) {
        if (body?.runId) {
          router.push(`/runs/${body.runId}` as Route);
          router.refresh();
          return;
        }
        router.refresh();
        return;
      }

      if (response.status === 202 && body?.state === "requested") {
        setRequested(true);
        return;
      }

      setFailure({
        code: body?.code ?? "error",
        message: body?.message ?? "Não foi possível refazer a varredura.",
        acceptAt: body?.acceptAt,
        required: body?.required,
        balance: body?.balance,
      });
    } catch {
      setFailure({
        code: "network",
        message: "Falha de rede ao iniciar nova varredura. Tente novamente.",
      });
    } finally {
      setBusy(false);
    }
  }

  const action = failure ? actionForError(failure, assetId) : null;

  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant={variant}
        size="md"
        loading={busy}
        disabled={disabled || busy}
        onClick={() => void handleRescan()}
        title={disabled ? "Aguarde a varredura atual terminar" : `Refazer varredura (${profile})`}
      >
        <BtnIcon name="refresh" />
        {busy ? "Iniciando…" : "Refazer varredura"}
      </Button>

      {requested ? (
        <p role="status" className="text-micro text-alabaster-300">
          Pedido de varredura enviado para aprovação do operador.
        </p>
      ) : null}

      {failure ? (
        <p role="alert" className="text-micro text-crit">
          {failure.message}
          {failure.required !== undefined && failure.balance !== undefined
            ? ` (necessário: ${failure.required}, saldo: ${failure.balance})`
            : ""}
          {action ? (
            <>
              {" "}
              <Link
                href={action.href as Route}
                className="underline decoration-ember underline-offset-4 hover:text-alabaster-100"
              >
                {action.label}
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
