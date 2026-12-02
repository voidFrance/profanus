"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Button } from "@/components/ui/button";
import { csrfHeaders } from "@/app/(app)/assets/csrf";

interface ApiError {
  code?: string;
  required?: number;
  balance?: number;
}

function errorMessage(status: number, body: ApiError | null): string {
  if (status === 402 && body?.required !== undefined) {
    return `Saldo insuficiente: a varredura custa ${body.required} créditos e restam ${body.balance ?? 0}.`;
  }
  if (status === 409) return "Este alvo não está liberado para varredura. Confirme a posse e tente de novo.";
  if (status === 429) return "Muitos pedidos seguidos. Espere um minuto e tente de novo.";
  return "Não foi possível iniciar a varredura. Tente de novo.";
}

/** Pede um run novo para o mesmo alvo e abre a página dele. */
export function RerunButton({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const rerun = async () => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/runs", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "content-type": "application/json",
          "idempotency-key": crypto.randomUUID(),
          ...csrfHeaders(),
        },
        body: JSON.stringify({ assetId, profile: "standard" }),
      });
      const body = (await response.json().catch(() => null)) as ({ run?: { id?: string } } & ApiError) | null;
      if (!response.ok || !body?.run?.id) {
        setMessage(errorMessage(response.status, body));
        setBusy(false);
        return;
      }
      router.push(`/runs/${body.run.id}` as Route);
    } catch {
      setMessage("Sem conexão com o servidor. Verifique sua internet e tente de novo.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-start gap-2 sm:items-end">
      <Button variant="primary" size="md" loading={busy} onClick={rerun}>
        Rodar de novo
      </Button>
      <p role="status" className="max-w-[40ch] text-micro tracking-normal text-sev-critical empty:hidden sm:text-right">
        {message}
      </p>
    </div>
  );
}
