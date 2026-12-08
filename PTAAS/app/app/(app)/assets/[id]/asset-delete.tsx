"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { csrfHeaders } from "../csrf";

// Apagar o ativo (DELETE /api/assets/:id). Cai com as autorizações, runs e achados.
export function AssetDelete({ assetId, value }: { assetId: string; value: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (busy) return;
    const ok = window.confirm(
      `Apagar ${value}? A prova de posse, as autorizações, as varreduras e os laudos deste alvo desaparecem.`,
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/assets/${assetId}`, {
        method: "DELETE",
        headers: { ...csrfHeaders() },
      });
      if (response.ok) {
        router.push("/assets");
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      setError(body?.message ?? "Não foi possível apagar agora.");
    } catch {
      setError("Falha de rede. Tente outra vez.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={remove}
        disabled={busy}
        className="w-fit border border-void-600 px-3 py-1.5 font-mono text-micro font-medium uppercase text-alabaster-400 transition-colors duration-140 hover:border-crit hover:text-crit disabled:opacity-40"
      >
        {busy ? "A apagar…" : "Apagar domínio"}
      </button>
      {error ? (
        <span role="alert" className="text-body text-crit">
          {error}
        </span>
      ) : null}
    </div>
  );
}
