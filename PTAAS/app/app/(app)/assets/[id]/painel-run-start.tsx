"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { csrfHeaders } from "../csrf";

export type RunProfile = "quick" | "standard" | "deep";

const PROFILES: readonly { code: RunProfile; label: string; hint: string }[] = [
  { code: "quick", label: "Quick", hint: "Checagem rápida de superfície" },
  { code: "standard", label: "Standard", hint: "Varredura completa padrão" },
  { code: "deep", label: "Deep", hint: "Cobertura aprofundada" },
];

interface RunStartError {
  code: string;
  message: string;
  acceptAt?: string | undefined;
  declareAt?: string | undefined;
  reason?: string | undefined;
  required?: number | undefined;
  balance?: number | undefined;
}

interface ApiResponse {
  runId?: string;
  requestId?: string;
  state?: string;
  code?: string;
  message?: string;
  acceptAt?: string;
  declareAt?: string;
  reason?: string;
  required?: number;
  balance?: number;
}

function actionForError(err: RunStartError): { href: string; label: string } | null {
  switch (err.code) {
    case "consent_required":
      return { href: err.acceptAt ?? "/termos", label: "Aceitar os termos" };
    case "insufficient_credits":
      return { href: "/creditos", label: "Comprar créditos" };
    case "authorization_missing":
    case "authorization_expired":
      return { href: "#asset-auth-title", label: "Declarar autorização" };
    case "ownership_unproven":
      return { href: "#asset-verify-section", label: "Verificar posse" };
    default:
      return null;
  }
}

export function PainelRunStart({
  assetId,
  costs,
  balance,
}: {
  assetId: string;
  costs: Record<RunProfile, number>;
  balance: number;
}) {
  const router = useRouter();
  const [profile, setProfile] = useState<RunProfile>("standard");
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [failure, setFailure] = useState<RunStartError | null>(null);

  const selectedCost = costs[profile];

  async function startRun() {
    if (busy) return;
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
        message: body?.message ?? "Não foi possível iniciar a varredura.",
        acceptAt: body?.acceptAt,
        declareAt: body?.declareAt,
        reason: body?.reason,
        required: body?.required,
        balance: body?.balance,
      });
    } catch {
      setFailure({
        code: "network",
        message: "Falha de rede ao iniciar a varredura. Tente novamente.",
      });
    } finally {
      setBusy(false);
    }
  }

  const action = failure ? actionForError(failure) : null;

  return (
    <section aria-labelledby="run-start-title" className="frame">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-void-700 px-4 py-3">
        <h2 id="run-start-title" className="text-body font-medium text-alabaster-100">
          Nova varredura
        </h2>
        <span className="font-mono text-micro tabular-nums text-alabaster-400">
          Saldo: <span className="text-alabaster-100">{balance.toLocaleString("pt-BR")}</span> créditos
        </span>
      </header>

      <div className="space-y-4 px-4 py-4">
        <fieldset className="space-y-2">
          <legend className="font-mono text-micro uppercase text-alabaster-400">
            Perfil da varredura
          </legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {PROFILES.map((item) => {
              const cost = costs[item.code];
              const selected = profile === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    setProfile(item.code);
                    setFailure(null);
                  }}
                  aria-pressed={selected}
                  className={`flex flex-col items-start border px-3.5 py-3 text-left transition-colors ${
                    selected
                      ? "border-ember bg-ember-wash text-alabaster-100"
                      : "border-void-700 bg-void-900 text-alabaster-300 hover-fine:border-alabaster-400"
                  }`}
                >
                  <span className="flex w-full items-center justify-between gap-2">
                    <span className="text-body font-medium text-alabaster-100">{item.label}</span>
                    <span className="font-mono text-micro tabular-nums text-ember-text">
                      {cost} créditos
                    </span>
                  </span>
                  <span className="mt-1 text-micro text-alabaster-400">{item.hint}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        {failure ? (
          <p role="alert" className="text-body text-crit">
            {failure.message}
            {failure.required !== undefined && failure.balance !== undefined
              ? ` (necessário: ${failure.required}, saldo: ${failure.balance})`
              : ""}
            {action ? (
              <>
                {" "}
                {action.href.startsWith("/") ? (
                  <Link
                    href={action.href as Route}
                    className="underline decoration-ember underline-offset-4 hover:text-alabaster-100"
                  >
                    {action.label}
                  </Link>
                ) : (
                  <a
                    href={action.href}
                    className="underline decoration-ember underline-offset-4 hover:text-alabaster-100"
                  >
                    {action.label}
                  </a>
                )}
              </>
            ) : null}
          </p>
        ) : null}

        {requested ? (
          <p role="status" className="text-body text-alabaster-200">
            Pedido de varredura enviado para aprovação do operador.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-void-700 pt-4">
          <span className="font-mono text-micro tabular-nums text-alabaster-400">
            Custo estimado: <span className="text-alabaster-100">{selectedCost} créditos</span>
          </span>
          <Button
            variant="primary"
            size="md"
            loading={busy}
            disabled={busy}
            onClick={() => void startRun()}
          >
            Iniciar varredura
          </Button>
        </div>
      </div>
    </section>
  );
}
