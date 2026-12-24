"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { csrfHeaders } from "@/app/(app)/assets/csrf";

interface ApiError {
  code?: string;
}

function errorMessage(status: number, body: ApiError | null): string {
  if (status === 409 && body?.code === "open_request_exists") {
    return "Já existe um pedido aberto para este alvo.";
  }
  if (status === 429) return "Muitos pedidos seguidos. Espere um minuto e tente de novo.";
  return "Não foi possível enviar o pedido. Tente de novo.";
}

/** Cria um pedido de reteste para o mesmo alvo; o run só nasce quando o operador aceita. */
export function RerunButton({ assetId, retestOf }: { assetId: string; retestOf?: string }) {
  const [busy, setBusy] = useState(false);
  const [requested, setRequested] = useState(false);
  const [message, setMessage] = useState("");

  const rerun = async () => {
    if (busy || requested) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/run-requests", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
          ...csrfHeaders(),
        },
        body: JSON.stringify({ assetId, kind: "retest", retestOf }),
      });
      const body = (await response.json().catch(() => null)) as ApiError | null;
      if (!response.ok) {
        setMessage(errorMessage(response.status, body));
        setBusy(false);
        return;
      }
      setRequested(true);
      setBusy(false);
    } catch {
      setMessage("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <Button variant="primary" size="md" loading={busy} disabled={requested} onClick={rerun}>
        {requested ? "Pedido registrado" : "Refazer o teste"}
      </Button>
      <p role="status" className={`max-w-[40ch] text-micro tracking-normal empty:hidden sm:text-right ${requested ? "text-alabaster-300" : "text-sev-critical"}`}>
        {requested ? "A mesma prova entra de novo quando o pedido for aceito." : message}
      </p>
    </div>
  );
}
