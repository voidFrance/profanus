"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BtnIcon, Button } from "@/components/ui/button";
import { csrfHeaders } from "@/app/(app)/assets/csrf";

interface RerunResponse {
  runId?: string;
  requestId?: string;
  state?: string;
  code?: string;
  message?: string;
  acceptAt?: string;
  required?: number;
  balance?: number;
}

interface RerunFailure {
  code: string;
  message: string;
  acceptAt?: string | undefined;
  required?: number | undefined;
  balance?: number | undefined;
}

function actionForError(
  err: RerunFailure,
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

function fallbackMessage(status: number, body: RerunResponse | null): string {
  if (body?.message) return body.message;
  if (status === 409 && body?.code === "open_request_exists") {
    return "Já existe um pedido aberto para este alvo.";
  }
  if (status === 429) return "Muitos pedidos seguidos. Espere um minuto e tente de novo.";
  return "Não foi possível refazer o teste. Tente de novo.";
}

/** Dispara um novo run de reteste via POST /api/runs (ou abre pedido se o modo operador estiver ativo). */
export function RerunButton({ assetId, retestOf }: { assetId: string; retestOf?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [failure, setFailure] = useState<RerunFailure | null>(null);

  const rerun = async () => {
    if (busy || requested) return;
    setBusy(true);
    setFailure(null);
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
          ...csrfHeaders(),
        },
        body: JSON.stringify({ assetId, kind: "retest", retestOf }),
      });
      const body = (await response.json().catch(() => null)) as RerunResponse | null;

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
        setBusy(false);
        return;
      }

      setFailure({
        code: body?.code ?? "error",
        message: fallbackMessage(response.status, body),
        acceptAt: body?.acceptAt,
        required: body?.required,
        balance: body?.balance,
      });
      setBusy(false);
    } catch {
      setFailure({
        code: "network",
        message: "Sem conexão com o servidor. Verifique sua internet e tente de novo.",
      });
      setBusy(false);
    }
  };

  const action = failure ? actionForError(failure, assetId) : null;

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <Button
        variant="primary"
        size="md"
        loading={busy}
        disabled={busy || requested}
        onClick={() => void rerun()}
      >
        <BtnIcon name="refresh" />
        {busy ? "Iniciando…" : requested ? "Pedido registrado" : "Refazer o teste"}
      </Button>
      {requested ? (
        <p role="status" className="max-w-[32ch] text-micro tracking-normal text-alabaster-300 sm:text-right">
          Pedido enviado para aprovação do operador.
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="max-w-[34ch] text-micro tracking-normal text-sev-critical sm:text-right">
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
