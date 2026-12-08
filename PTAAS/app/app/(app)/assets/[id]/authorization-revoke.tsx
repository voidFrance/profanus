"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { csrfHeaders } from "../csrf";

// Revogar a autorização vigente (DELETE /api/assets/:id/authorization).
export function AuthorizationRevoke({ assetId }: { assetId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revoke() {
    if (busy) return;
    if (!window.confirm("Revogar a autorização deste alvo? Nenhuma varredura nova poderá ser disparada até declarar outra.")) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/assets/${assetId}/authorization`, {
        method: "DELETE",
        headers: { ...csrfHeaders() },
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ?? "Não foi possível revogar agora.");
    } catch {
      setError("Falha de rede. Tente outra vez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={revoke}
        disabled={busy}
        className="w-fit border border-void-600 px-3 py-1.5 font-mono text-micro font-medium uppercase text-alabaster-200 disabled:opacity-40"
      >
        {busy ? "A revogar…" : "Revogar autorização"}
      </button>
      {error ? (
        <span role="alert" className="text-body text-crit">
          {error}
        </span>
      ) : null}
    </div>
  );
}
